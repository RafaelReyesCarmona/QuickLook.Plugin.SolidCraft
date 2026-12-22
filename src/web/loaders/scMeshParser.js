/**
 * Decoder for the saved display meshes of a SolidCraft design (`.sc`).
 *
 * `cache/preview.json` (solidcraft-preview/1 or /2) lists one contiguous slice of
 * `cache/preview.bin` per body. A slice is little-endian and one of:
 *
 *   SCMESH01  u64 coordinateCount, u64 indexCount,
 *             f64[coordinateCount], u32[indexCount]
 *   SCMESH02  u64 coordinateCount, u64 indexCount, u64 normalCount,
 *             f64[coordinateCount], u32[indexCount], f64[normalCount]   (a normal per corner)
 *   SCCOPY01  u64 sliceIndex, f64[16] placement (row vector: [x y z 1] * M)
 *
 * Counts are scalar values, not vertices or triangles. Units are millimetres, Z up.
 * Reference: tangency-labs/solidcraft, crates/design-preview/src/model.rs (MIT OR Apache-2.0).
 */

const MAX_BODIES = 1024;
const MAX_TRIANGLES = 1_000_000;

/** Linear RGB (as SolidCraft stores it) to the sRGB values the renderer expects. */
function linearToSrgb(c) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function readCount(view, offset) {
  const n = Number(view.getBigUint64(offset, true));
  if (!Number.isSafeInteger(n)) throw new Error('Corrupt .sc mesh: count out of range.');
  return n;
}

function decodeMesh(bytes, view, shaded) {
  const coords = readCount(view, 8);
  const indexCount = readCount(view, 16);
  const normalCount = shaded ? readCount(view, 24) : 0;
  const header = shaded ? 32 : 24;
  const indexStart = header + coords * 8;
  const normalStart = indexStart + indexCount * 4;
  if (
    normalStart + normalCount * 8 !== bytes.byteLength ||
    coords % 3 !== 0 ||
    indexCount % 3 !== 0 ||
    (normalCount !== 0 && normalCount !== indexCount * 3)
  ) {
    throw new Error('Corrupt .sc mesh: sizes do not match.');
  }
  const positions = new Float64Array(coords);
  for (let i = 0; i < coords; i++) {
    const v = view.getFloat64(header + i * 8, true);
    if (!Number.isFinite(v)) throw new Error('Corrupt .sc mesh: invalid coordinate.');
    positions[i] = v;
  }
  const vertexCount = coords / 3;
  const indices = new Uint32Array(indexCount);
  for (let i = 0; i < indexCount; i++) {
    const v = view.getUint32(indexStart + i * 4, true);
    if (v >= vertexCount) throw new Error('Corrupt .sc mesh: index out of range.');
    indices[i] = v;
  }
  const normals = new Float64Array(normalCount);
  for (let i = 0; i < normalCount; i++) normals[i] = view.getFloat64(normalStart + i * 8, true);
  return { positions, indices, normals };
}

/** An earlier body's mesh moved by a 4x4 placement. */
function placeMesh(source, view) {
  const m = [];
  for (let i = 0; i < 16; i++) m.push(view.getFloat64(16 + i * 8, true));
  if (!m.every(Number.isFinite)) throw new Error('Corrupt .sc mesh: invalid placement.');
  const apply = (values, w) => {
    const out = new Float64Array(values.length);
    for (let i = 0; i < values.length; i += 3) {
      const x = values[i], y = values[i + 1], z = values[i + 2];
      out[i] = x * m[0] + y * m[4] + z * m[8] + w * m[12];
      out[i + 1] = x * m[1] + y * m[5] + z * m[9] + w * m[13];
      out[i + 2] = x * m[2] + y * m[6] + z * m[10] + w * m[14];
    }
    return out;
  };
  const mesh = { positions: apply(source.positions, 1), indices: source.indices, normals: apply(source.normals, 0) };
  const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);
  if (det < 0) {
    // A mirrored copy: restore outward winding by swapping two corners of each triangle.
    mesh.indices = source.indices.slice();
    for (let t = 0; t < mesh.indices.length; t += 3) {
      [mesh.indices[t + 1], mesh.indices[t + 2]] = [mesh.indices[t + 2], mesh.indices[t + 1]];
      for (let k = 0; k < 3 && mesh.normals.length; k++) {
        const a = t * 3 + 3 + k, b = t * 3 + 6 + k;
        [mesh.normals[a], mesh.normals[b]] = [mesh.normals[b], mesh.normals[a]];
      }
    }
  }
  return mesh;
}

/**
 * Turns per-corner normals into an indexed mesh: corners share a vertex when they
 * share both the point and the normal, so hard edges stay hard.
 */
function toRenderMesh({ positions, indices, normals }) {
  if (!normals.length) {
    return { position: Float32Array.from(positions), index: indices.slice(), normal: null };
  }
  const variants = new Array(positions.length / 3);
  const position = [];
  const normal = [];
  const index = new Uint32Array(indices.length);
  for (let c = 0; c < indices.length; c++) {
    const v = indices[c];
    let nx = normals[c * 3], ny = normals[c * 3 + 1], nz = normals[c * 3 + 2];
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length; ny /= length; nz /= length;
    const list = variants[v] || (variants[v] = []);
    let found = list.find((id) =>
      Math.abs(normal[id * 3] - nx) < 1e-4 &&
      Math.abs(normal[id * 3 + 1] - ny) < 1e-4 &&
      Math.abs(normal[id * 3 + 2] - nz) < 1e-4);
    if (found === undefined) {
      found = position.length / 3;
      position.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
      normal.push(nx, ny, nz);
      list.push(found);
    }
    index[c] = found;
  }
  return { position: new Float32Array(position), index, normal: new Float32Array(normal) };
}

/**
 * @param {Uint8Array} manifestBytes  cache/preview.json
 * @param {Uint8Array} data           cache/preview.bin
 * @returns {Array<{ name: string, position: Float32Array, index: Uint32Array,
 *   normal: Float32Array | null, color: number[] | null, colorSpace: string }>}
 */
export function decodeScPreview(manifestBytes, data) {
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
  if (!/^solidcraft-preview\/[12]$/.test(manifest.format)) {
    throw new Error(`Unsupported .sc preview format: ${manifest.format}`);
  }
  const entries = manifest.meshes;
  if (!Array.isArray(entries) || !entries.length || entries.length > MAX_BODIES) {
    throw new Error('Corrupt .sc preview: invalid body list.');
  }
  const full = []; // decoded meshes stored in full, null for placed copies
  const meshes = [];
  let end = 0;
  let triangles = 0;
  for (const entry of entries) {
    if (entry.offset !== end || !(entry.length >= 8) || end + entry.length > data.byteLength) {
      throw new Error('Corrupt .sc preview: body outside the mesh data.');
    }
    end += entry.length;
    const bytes = data.subarray(entry.offset, end);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = String.fromCharCode(...bytes.subarray(0, 8));
    let mesh;
    if (tag === 'SCCOPY01') {
      const source = bytes.byteLength === 144 ? full[readCount(view, 8)] : null;
      if (!source) throw new Error('Corrupt .sc preview: invalid placed copy.');
      mesh = placeMesh(source, view);
      full.push(null);
    } else if (tag === 'SCMESH01' || tag === 'SCMESH02') {
      mesh = decodeMesh(bytes, view, tag === 'SCMESH02');
      full.push(mesh);
    } else {
      throw new Error(`Unsupported .sc mesh type: ${tag}`);
    }
    triangles += mesh.indices.length / 3;
    if (triangles > MAX_TRIANGLES) throw new Error('.sc preview has too many triangles.');
    if (!mesh.indices.length) continue;
    const color = Array.isArray(entry.color) && entry.color.length >= 3
      ? entry.color.slice(0, 3).map((c) => linearToSrgb(Math.min(1, Math.max(0, Number(c) || 0))))
      : null;
    meshes.push({
      name: String(entry.name || `Body ${meshes.length + 1}`),
      ...toRenderMesh(mesh),
      color,
      colorSpace: 'srgb'
    });
  }
  return meshes;
}

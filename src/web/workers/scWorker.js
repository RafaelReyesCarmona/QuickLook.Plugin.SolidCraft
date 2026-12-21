/**
 * SolidCraft .sc file parser worker.
 * .sc is a ZIP container. Extracts:
 *   - cache/preview.bin → SCMESH01 binary mesh (3D)
 *   - cache/thumbnail.png → static image fallback
 */
import { unzipSync } from 'fflate';

self.onmessage = (e) => {
  const { type, buffer, fileName, loadId } = e.data;
  if (type !== 'PARSE_SC') return;

  try {
    const uint8 = new Uint8Array(buffer);

    // Validate ZIP magic
    if (uint8.length < 4 || uint8[0] !== 0x50 || uint8[1] !== 0x4B) {
      self.postMessage({ type: 'SC_PARSE_ERROR', message: 'Not a valid .sc (ZIP) file', loadId });
      return;
    }

    // Unzip
    const files = unzipSync(uint8);

    // Try 3D mesh: cache/preview.bin
    const previewBin = files['cache/preview.bin'] || files['cache\\preview.bin'];
    if (previewBin) {
      const geo = parseSCMESH01(previewBin);
      if (geo) {
        self.postMessage({
          type: 'SC_PARSE_SUCCESS',
          loadId,
          result: {
            meshes: [geo],
            format: 'SC',
            upAxisHint: 'Z'
          }
        });
        return;
      }
    }

    // Fallback: cache/thumbnail.png
    const thumbnail = files['cache/thumbnail.png'] || files['cache\\thumbnail.png'];
    if (thumbnail) {
      const dataUrl = arrayBufferToDataUrl(thumbnail, 'image/png');
      self.postMessage({
        type: 'SC_PARSE_SUCCESS',
        loadId,
        result: {
          meshes: [],
          previewPngDataUrl: dataUrl,
          format: 'SC'
        }
      });
      return;
    }

    self.postMessage({
      type: 'SC_PARSE_ERROR',
      message: 'No preview cache in .sc file. Enable "Save display meshes" in SolidCraft preferences.',
      loadId
    });
  } catch (err) {
    self.postMessage({
      type: 'SC_PARSE_ERROR',
      message: err.message || 'Unknown error parsing .sc',
      loadId
    });
  }
};

/**
 * Parse SCMESH01 binary format into a Three.js-compatible mesh descriptor.
 * Format (little-endian):
 *   offset 0:  magic "SCMESH01" (8 bytes)
 *   offset 8:  vertex_count (u64)
 *   offset 16: triangle_count (u64)
 *   offset 24: positions (vertex_count × 3 × f64)
 *   offset ...: indices (triangle_count × 3 × u32)
 */
function parseSCMESH01(data) {
  if (data.length < 24) return null;

  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);

  // Validate magic
  const magic = new TextDecoder().decode(new Uint8Array(data.buffer, data.byteOffset, 8));
  if (magic !== 'SCMESH01') return null;

  const vertexCount = Number(dv.getBigUint64(8, true));
  const triCount = Number(dv.getBigUint64(16, true));

  // Safety limits
  if (vertexCount > 1_000_000 || triCount > 500_000) return null;

  const posOffset = 24;
  const positions = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount * 3; i++) {
    positions[i] = dv.getFloat64(posOffset + i * 8, true);
  }

  const idxOffset = posOffset + vertexCount * 3 * 8;
  const indices = new Uint32Array(triCount * 3);
  for (let i = 0; i < triCount * 3; i++) {
    indices[i] = dv.getUint32(idxOffset + i * 4, true);
  }

  return {
    name: 'SolidCraft Mesh',
    position: positions,
    index: indices,
    normal: null  // computed by rendererCore.ingestTessellatedModel
  };
}

function arrayBufferToDataUrl(bytes, mimeType) {
  let binary = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}   
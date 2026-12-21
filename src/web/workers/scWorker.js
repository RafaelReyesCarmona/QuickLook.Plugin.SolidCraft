import { unzipSync } from 'fflate';

self.onmessage = (e) => {
    const { type, buffer, fileName, loadId } = e.data;
    if (type !== 'PARSE_SC') return;

    try {
        const uint8 = new Uint8Array(buffer);
        if (uint8.length < 4 || uint8[0] !== 0x50 || uint8[1] !== 0x4B) {
            self.postMessage({ type: 'SC_PARSE_ERROR', message: 'Not a valid .sc (ZIP) file', loadId });
            return;
        }

        const files = unzipSync(uint8);

        // Intentar preview.bin (3D mesh)
        const previewBin = files['cache/preview.bin'] || files['cache\\preview.bin'];
        if (previewBin) {
            const geo = parseSCMESH(previewBin);
            if (geo) {
                const transferSet = new Set();
                transferSet.add(geo.position.buffer);
                transferSet.add(geo.index.buffer);
                if (geo.normal) transferSet.add(geo.normal.buffer);
                const transferables = Array.from(transferSet);

                self.postMessage({
                    type: 'SC_PARSE_SUCCESS',
                    loadId,
                    result: { meshes: [geo], format: 'SC', upAxisHint: 'Y' }
                }, transferables);
                return;
            }
        }

        // Fallback: thumbnail.png
        const thumbnail = files['cache/thumbnail.png'] || files['cache\\thumbnail.png'];
        if (thumbnail) {
            const dataUrl = arrayBufferToDataUrl(thumbnail, 'image/png');
            self.postMessage({
                type: 'SC_PARSE_SUCCESS',
                loadId,
                result: { meshes: [], previewPngDataUrl: dataUrl, format: 'SC' }
            });
            return;
        }

        self.postMessage({
            type: 'SC_PARSE_ERROR',
            message: 'No preview data in .sc file. Enable "Save display meshes" in SolidCraft preferences.',
            loadId
        });
    } catch (err) {
        self.postMessage({ type: 'SC_PARSE_ERROR', message: err.message || 'Unknown error', loadId });
    }
};

/**
 * Parse SCMESH02 (or future SCMESH03+) from SolidCraft preview.bin.
 *
 * Current format (SCMESH02):
 *   offset 0:   magic "SCMESH02" (8 bytes)
 *   offset 8:   vertex_count (u64)
 *   offset 16:  triangle_count (u64)
 *   offset 24:  index_count (u64)
 *   offset 32:  positions (vertex_count × 3 × f64)
 *   offset 32 + vertex_count*24: normals (f64, values in [-1,1])
 *
 * Indices are NOT present in SCMESH02. If a future version adds them
 * (u32 array after normals), this parser will detect and use them.
 *
 * Returns null if indices cannot be found (falls through to thumbnail).
 */
function parseSCMESH(data) {
    if (data.length < 32) return null;

    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);

    const magic = new TextDecoder().decode(new Uint8Array(data.buffer, data.byteOffset, 8));
    if (magic !== 'SCMESH02' && magic !== 'SCMESH03') return null;

    const vertexCount = Number(dv.getBigUint64(8, true));
    const triCount = Number(dv.getBigUint64(16, true));
    const indexCount = Number(dv.getBigUint64(24, true));

    // Safety limits
    if (vertexCount < 3 || vertexCount > 5_000_000) return null;
    if (triCount > 2_000_000) return null;
    if (indexCount !== triCount * 3) return null;

    const posOffset = 32;
    const posEnd = posOffset + vertexCount * 3 * 8;
    if (posEnd > data.length) return null;

    // Parse positions (f64)
    const positions = new Float32Array(vertexCount * 3);
    for (let i = 0; i < vertexCount * 3; i++)
        positions[i] = dv.getFloat64(posOffset + i * 8, true);

    // Parse normals (f64) — present in SCMESH02
    const normalsOffset = posEnd;
    const normalsSize = vertexCount * 3 * 8;
    let normals = null;
    if (normalsOffset + normalsSize <= data.length) {
        normals = new Float32Array(vertexCount * 3);
        for (let i = 0; i < vertexCount * 3; i++)
            normals[i] = dv.getFloat64(normalsOffset + i * 8, true);
    }

    // Try to find indices after normals
    const idxOffset = normalsOffset + normalsSize;
    const indicesSize = indexCount * 4; // u32

    let indices = null;
    if (idxOffset + indicesSize <= data.length) {
        // Validate: first 9 u32 values must all be < vertexCount
        let valid = true;
        for (let i = 0; i < Math.min(9, indexCount); i++) {
            const v = dv.getUint32(idxOffset + i * 4, true);
            if (v >= vertexCount) { valid = false; break; }
        }
        if (valid) {
            indices = new Uint32Array(indexCount);
            for (let i = 0; i < indexCount; i++)
                indices[i] = dv.getUint32(idxOffset + i * 4, true);
        }
    }

    // If no valid indices found, we cannot render a mesh
    if (!indices) return null;

    return {
        name: 'SolidCraft Mesh',
        position: positions,
        index: indices,
        normal: normals
    };
}

function arrayBufferToDataUrl(bytes, mimeType) {
    let binary = '';
    const chunk = 8192;
    for (let i = 0; i < bytes.length; i += chunk)
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return `data:${mimeType};base64,${btoa(binary)}`;
}   
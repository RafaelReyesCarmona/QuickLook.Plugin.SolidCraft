import { unzipSync } from 'fflate';
import { decodeScPreview } from '../loaders/scMeshParser.js';

// Only these entries are inflated; the B-rep cache and document can be much larger.
// The limits guard against oversized (zip bomb) entries.
const WANTED = {
  'cache/preview.json': 1 << 20,
  'cache/preview.bin': 64 << 20,
  'cache/thumbnail.png': 4 << 20
};

self.onmessage = (e) => {
  const { type, buffer, loadId } = e.data;
  if (type !== 'PARSE_SC') return;
  const fail = (message) => self.postMessage({ type: 'SC_PARSE_ERROR', message, loadId });

  try {
    const started = performance.now();
    const found = {};
    const files = unzipSync(new Uint8Array(buffer), {
      filter: (file) => {
        const name = file.name.replace(/\\/g, '/');
        return name in WANTED && file.originalSize <= WANTED[name];
      }
    });
    for (const [name, bytes] of Object.entries(files)) found[name.replace(/\\/g, '/')] = bytes;

    let meshError = null;
    if (found['cache/preview.json'] && found['cache/preview.bin']) {
      try {
        const meshes = decodeScPreview(found['cache/preview.json'], found['cache/preview.bin']);
        if (meshes.length) {
          const transfer = meshes.flatMap((m) => [m.position.buffer, m.index.buffer, ...(m.normal ? [m.normal.buffer] : [])]);
          self.postMessage({
            type: 'SC_PARSE_SUCCESS',
            loadId,
            result: { meshes, format: 'SC', upAxisHint: 'Z', elapsedMs: performance.now() - started }
          }, transfer);
          return;
        }
      } catch (err) {
        meshError = err.message; // fall back to the thumbnail
      }
    }

    const thumbnail = found['cache/thumbnail.png'];
    if (thumbnail) {
      self.postMessage({
        type: 'SC_PARSE_SUCCESS',
        loadId,
        result: { meshes: [], previewPngDataUrl: toDataUrl(thumbnail), format: 'SC' }
      });
      return;
    }

    fail(meshError || 'This .sc file has no saved display mesh. Open it in SolidCraft and use Save to add one.');
  } catch (err) {
    fail(err.message || 'Not a valid .sc (ZIP) file');
  }
};

function toDataUrl(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

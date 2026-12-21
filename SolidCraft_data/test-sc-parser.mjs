// test-sc-parser.mjs
import { unzipSync } from 'fflate';
import { readFileSync } from 'fs';

const buf = readFileSync('Sample.sc');
const files = unzipSync(new Uint8Array(buf));
console.log('ZIP entries:', Object.keys(files));

const previewBin = files['cache/preview.bin'];
console.log('preview.bin size:', previewBin?.length);

// Parse SCMESH02
const dv = new DataView(previewBin.buffer, previewBin.byteOffset, previewBin.byteLength);
const magic = new TextDecoder().decode(new Uint8Array(previewBin.buffer, previewBin.byteOffset, 8));
console.log('Magic:', magic);

const vertexCount = Number(dv.getBigUint64(8, true));
const triCount = Number(dv.getBigUint64(16, true));
const indexCount = Number(dv.getBigUint64(24, true));
console.log(`Vertices: ${vertexCount}, Tris: ${triCount}, Indices: ${indexCount}`);

const posOffset = 32;
const positions = new Float32Array(vertexCount * 3);
for (let i = 0; i < vertexCount * 3; i++)
    positions[i] = dv.getFloat64(posOffset + i * 8, true);

console.log('First 3 positions:', positions[0], positions[1], positions[2]);
console.log('Last 3 positions:', positions[positions.length-3], positions[positions.length-2], positions[positions.length-1]);

const idxOffset = posOffset + vertexCount * 3 * 8;
const indices = new Uint32Array(indexCount);
for (let i = 0; i < indexCount; i++)
    indices[i] = dv.getUint32(idxOffset + i * 4, true);

console.log('First 3 indices:', indices[0], indices[1], indices[2]);
console.log('Max index:', Math.max(...indices), '< vertexCount?', Math.max(...indices) < vertexCount);

// Bounding box
let minX=Infinity, minY=Infinity, minZ=Infinity, maxX=-Infinity, maxY=-Infinity, maxZ=-Infinity;
for (let i = 0; i < vertexCount; i++) {
    const x = positions[i*3], y = positions[i*3+1], z = positions[i*3+2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
}
console.log(`BBox: X[${minX.toFixed(2)}, ${maxX.toFixed(2)}] Y[${minY.toFixed(2)}, ${maxY.toFixed(2)}] Z[${minZ.toFixed(2)}, ${maxZ.toFixed(2)}]`);
console.log(`Size: ${(maxX-minX).toFixed(2)} x ${(maxY-minY).toFixed(2)} x ${(maxZ-minZ).toFixed(2)} mm`);   
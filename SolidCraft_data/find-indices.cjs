const { readFileSync } = require('fs');
const { unzipSync } = require('fflate');

const buf = readFileSync('Sample.sc');
const files = unzipSync(new Uint8Array(buf));
const data = files['cache/preview.bin'];

const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
const vertexCount = Number(dv.getBigUint64(8, true));
const triCount = Number(dv.getBigUint64(16, true));
const indexCount = Number(dv.getBigUint64(24, true));

console.log(`vertexCount=${vertexCount}, triCount=${triCount}, indexCount=${indexCount}`);
console.log(`File size: ${data.length}`);
console.log(`Positions end at: ${32 + vertexCount * 3 * 8}`);
console.log(`Expected indices size (u32): ${indexCount * 4}`);
console.log(`Expected indices size (u16): ${indexCount * 2}`);
console.log('');

// Buscar la primera posición donde 3 u32 consecutivos sean todos < vertexCount
console.log('Scanning for valid u32 index triplets...');
const posEnd = 32 + vertexCount * 3 * 8;
let found = -1;
for (let off = posEnd; off <= data.length - 12; off += 4) {
    const a = dv.getUint32(off, true);
    const b = dv.getUint32(off + 4, true);
    const c = dv.getUint32(off + 8, true);
    if (a < vertexCount && b < vertexCount && c < vertexCount) {
        // Verificar más: los siguientes 9 u32 también deben ser válidos
        let allValid = true;
        for (let i = 0; i < 12; i++) {
            const v = dv.getUint32(off + i * 4, true);
            if (v >= vertexCount) { allValid = false; break; }
        }
        if (allValid) {
            found = off;
            break;
        }
    }
}

if (found >= 0) {
    console.log(`FOUND indices at offset: ${found}`);
    console.log(`Gap between positions end and indices: ${found - posEnd} bytes`);
    const first10 = [];
    for (let i = 0; i < 10; i++) first10.push(dv.getUint32(found + i * 4, true));
    console.log('First 10 indices:', first10);
    console.log(`Indices end at: ${found + indexCount * 4}`);
    console.log(`Remaining after indices: ${data.length - (found + indexCount * 4)} bytes`);
} else {
    console.log('NOT FOUND as u32. Trying u16...');
    for (let off = posEnd; off <= data.length - 6; off += 2) {
        const a = dv.getUint16(off, true);
        const b = dv.getUint16(off + 2, true);
        const c = dv.getUint16(off + 4, true);
        if (a < vertexCount && b < vertexCount && c < vertexCount) {
            let allValid = true;
            for (let i = 0; i < 18; i++) {
                const v = dv.getUint16(off + i * 2, true);
                if (v >= vertexCount) { allValid = false; break; }
            }
            if (allValid) {
                found = off;
                console.log(`FOUND indices (u16) at offset: ${found}`);
                console.log(`Gap: ${found - posEnd} bytes`);
                const first10 = [];
                for (let i = 0; i < 10; i++) first10.push(dv.getUint16(found + i * 2, true));
                console.log('First 10 indices:', first10);
                break;
            }
        }
    }
    if (found < 0) console.log('NOT FOUND as u16 either.');
}   
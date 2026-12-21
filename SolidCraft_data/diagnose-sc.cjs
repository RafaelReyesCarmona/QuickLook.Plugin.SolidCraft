const { readFileSync } = require('fs');
const { unzipSync } = require('fflate');

const buf = readFileSync('Sample.sc');
const files = unzipSync(new Uint8Array(buf));
const data = files['cache/preview.bin'];
const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
const uint8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);

const vertexCount = Number(dv.getBigUint64(8, true));
const triCount = Number(dv.getBigUint64(16, true));
const indexCount = Number(dv.getBigUint64(24, true));
const posEnd = 32 + vertexCount * 3 * 8;

console.log(`=== FILE LAYOUT ===`);
console.log(`File size: ${data.length}`);
console.log(`Header: 0-31 (32 bytes)`);
console.log(`Positions: 32-${posEnd-1} (${posEnd-32} bytes)`);
console.log(`Remaining: ${data.length - posEnd} bytes`);
console.log('');

// Hex dump: 64 bytes justo ANTES del fin de positions
console.log('=== HEX: 64 bytes before positions end (offset ' + (posEnd - 64) + ') ===');
for (let i = posEnd - 64; i < posEnd; i += 16) {
    let hex = '', ascii = '';
    for (let j = i; j < i + 16 && j < posEnd; j++) {
        hex += uint8[j].toString(16).padStart(2, '0') + ' ';
        ascii += (uint8[j] >= 32 && uint8[j] < 127) ? String.fromCharCode(uint8[j]) : '.';
    }
    console.log(i.toString().padStart(6) + '  ' + hex + ' |' + ascii + '|');
}

// Hex dump: 128 bytes DESPUÉS del fin de positions
console.log('\n=== HEX: 128 bytes after positions end (offset ' + posEnd + ') ===');
for (let i = posEnd; i < posEnd + 128 && i < data.length; i += 16) {
    let hex = '', ascii = '';
    for (let j = i; j < i + 16 && j < data.length; j++) {
        hex += uint8[j].toString(16).padStart(2, '0') + ' ';
        ascii += (uint8[j] >= 32 && uint8[j] < 127) ? String.fromCharCode(uint8[j]) : '.';
    }
    console.log(i.toString().padStart(6) + '  ' + hex + ' |' + ascii + '|');
}

// Hex dump: últimos 64 bytes del archivo
console.log('\n=== HEX: last 64 bytes (offset ' + (data.length - 64) + ') ===');
for (let i = data.length - 64; i < data.length; i += 16) {
    let hex = '', ascii = '';
    for (let j = i; j < i + 16 && j < data.length; j++) {
        hex += uint8[j].toString(16).padStart(2, '0') + ' ';
        ascii += (uint8[j] >= 32 && uint8[j] < 127) ? String.fromCharCode(uint8[j]) : '.';
    }
    console.log(i.toString().padStart(6) + '  ' + hex + ' |' + ascii + '|');
}

// Buscar u32 < vertexCount en TODO el archivo (no solo tras positions)
console.log('\n=== SEARCH: first 20 u32 values < ' + vertexCount + ' in entire file ===');
let count = 0;
for (let off = 32; off <= data.length - 4 && count < 20; off += 4) {
    const v = dv.getUint32(off, true);
    if (v < vertexCount) {
        // Verificar si los 2 siguientes también son < vertexCount
        const v1 = off + 4 <= data.length - 4 ? dv.getUint32(off + 4, true) : 999999;
        const v2 = off + 8 <= data.length - 4 ? dv.getUint32(off + 8, true) : 999999;
        const marker = (v1 < vertexCount && v2 < vertexCount) ? ' *** TRIPLET' : '';
        console.log(`  offset ${off}: ${v}${marker}`);
        count++;
    }
}
if (count === 0) console.log('  NONE FOUND in entire file!');

// Probar: ¿y si los "indices" son en realidad u32 pero con un offset base?
// Buscar el valor más pequeño u32 en la zona posEnd..data.length
console.log('\n=== MIN u32 values in remaining zone (offset ' + posEnd + ' to end) ===');
let minVal = 4294967295, minOff = -1;
let secondMin = 4294967295, secondOff = -1;
for (let off = posEnd; off <= data.length - 4; off += 4) {
    const v = dv.getUint32(off, true);
    if (v < minVal) {
        secondMin = minVal; secondOff = minOff;
        minVal = v; minOff = off;
    } else if (v < secondMin) {
        secondMin = v; secondOff = off;
    }
}
console.log(`  Min u32: ${minVal} at offset ${minOff}`);
console.log(`  2nd min: ${secondMin} at offset ${secondOff}`);

// ¿Y si el formato tiene normals f32 entre positions e indices?
const normalsF32Size = vertexCount * 3 * 4;
console.log(`\n=== HYPOTHESIS: normals f32 after positions ===`);
console.log(`normals f32 size: ${normalsF32Size}`);
const hypoIdxOffset = posEnd + normalsF32Size;
console.log(`Hypothetical indices offset: ${hypoIdxOffset}`);
if (hypoIdxOffset + 12 <= data.length) {
    const t0 = dv.getUint32(hypoIdxOffset, true);
    const t1 = dv.getUint32(hypoIdxOffset + 4, true);
    const t2 = dv.getUint32(hypoIdxOffset + 8, true);
    console.log(`  First 3 u32 there: ${t0}, ${t1}, ${t2}`);
    console.log(`  All < ${vertexCount}? ${t0 < vertexCount && t1 < vertexCount && t2 < vertexCount}`);
}

// ¿Y si normals f64?
const normalsF64Size = vertexCount * 3 * 8;
console.log(`\n=== HYPOTHESIS: normals f64 after positions ===`);
console.log(`normals f64 size: ${normalsF64Size}`);
const hypoIdx2 = posEnd + normalsF64Size;
console.log(`Hypothetical indices offset: ${hypoIdx2}`);
if (hypoIdx2 + 12 <= data.length) {
    const t0 = dv.getUint32(hypoIdx2, true);
    const t1 = dv.getUint32(hypoIdx2 + 4, true);
    const t2 = dv.getUint32(hypoIdx2 + 8, true);
    console.log(`  First 3 u32 there: ${t0}, ${t1}, ${t2}`);
    console.log(`  All < ${vertexCount}? ${t0 < vertexCount && t1 < vertexCount && t2 < vertexCount}`);
} else {
    console.log(`  Offset ${hypoIdx2} exceeds file size (${data.length})`);
}   
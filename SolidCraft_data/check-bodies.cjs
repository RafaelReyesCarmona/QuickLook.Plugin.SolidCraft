const { readFileSync } = require('fs');
const { unzipSync } = require('fflate');

const buf = readFileSync('Sample.sc');
const files = unzipSync(new Uint8Array(buf));

// 1. model.json
const modelJson = JSON.parse(Buffer.from(files['cache/model.json']).toString());
console.log('=== cache/model.json ===');
console.log(JSON.stringify(modelJson, null, 2).substring(0, 2000));

// 2. bodies.bin
const bodiesBin = files['cache/bodies.bin'];
console.log(`\n=== cache/bodies.bin ===`);
console.log(`Size: ${bodiesBin.length} bytes`);
const dv = new DataView(bodiesBin.buffer, bodiesBin.byteOffset, bodiesBin.byteLength);
console.log(`First 32 bytes hex: ${Buffer.from(bodiesBin.slice(0, 32)).toString('hex')}`);
console.log(`First 8 bytes ascii: ${String.fromCharCode(...bodiesBin.slice(0, 8))}`);

// Try to find u32 indices < 8073 in bodies.bin
console.log(`\nSearching for u32 triplets < 8073 in bodies.bin...`);
let found = 0;
for (let off = 0; off <= bodiesBin.length - 12 && found < 10; off += 4) {
    const a = dv.getUint32(off, true);
    const b = dv.getUint32(off + 4, true);
    const c = dv.getUint32(off + 8, true);
    if (a < 8073 && b < 8073 && c < 8073 && (a !== b || b !== c)) {
        console.log(`  offset ${off}: [${a}, ${b}, ${c}]`);
        found++;
    }
}
if (found === 0) console.log('  None found.');

// 3. preview.json (ya lo tienes pero por si acaso)
const prevJson = JSON.parse(Buffer.from(files['cache/preview.json']).toString());
console.log(`\n=== cache/preview.json ===`);
console.log(JSON.stringify(prevJson, null, 2));   
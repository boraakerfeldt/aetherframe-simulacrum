import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODELS_DIR = path.resolve(__dirname, '..', 'public', 'models');

function walk(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walk(p));
    else if (ent.name.endsWith('.glb')) out.push(p);
  }
  return out;
}

const files = walk(MODELS_DIR).sort();
let valid = 0;
for (const f of files) {
  const buf = fs.readFileSync(f);
  const magic = buf.readUInt32LE(0);
  const ver = buf.readUInt32LE(4);
  const ok = magic === 0x46546C67 && ver === 2;
  if (!ok) {
    console.error(`INVALID GLB: ${f}`);
    process.exit(1);
  }
  valid++;
  console.log(`OK ${path.relative(MODELS_DIR, f)} (${(buf.length / 1024).toFixed(1)} KB)`);
}
console.log(`Verified ${valid} valid glTF 2.0 binary (.glb) assets.`);
if (valid !== 17) {
  console.error(`Expected 17 GLB files, found ${valid}`);
  process.exit(1);
}

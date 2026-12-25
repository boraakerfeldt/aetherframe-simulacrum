import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '..', 'public', 'models', 'characters', 'exoframe_base.glb');

const URLS = [
  'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Xbot.glb',
  'https://threejs.org/examples/models/gltf/Xbot.glb',
  'https://raw.githubusercontent.com/mrdoob/three.js/r172/examples/models/gltf/Xbot.glb'
];

function download(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Too many redirects'));
    const req = https.get(url, { headers: { 'User-Agent': 'AetherframeAssetFetcher/1.0' }, timeout: 25000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        return resolve(download(nextUrl, redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} from ${url}`));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error(`Timeout downloading ${url}`));
    });
  });
}

function isValidGlb(buf) {
  return buf.length > 100000 && buf.readUInt32LE(0) === 0x46546C67 && buf.readUInt32LE(4) === 2;
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  if (fs.existsSync(OUT_PATH)) {
    const existing = fs.readFileSync(OUT_PATH);
    if (isValidGlb(existing)) {
      console.log(`Already present and valid: ${OUT_PATH} (${existing.length} bytes)`);
      return;
    }
  }
  let lastErr;
  for (const url of URLS) {
    try {
      console.log(`Fetching ${url} ...`);
      const buf = await download(url);
      if (!isValidGlb(buf)) {
        throw new Error(`Downloaded file invalid glTF 2.0 header or too small (${buf.length} bytes)`);
      }
      fs.writeFileSync(OUT_PATH, buf);
      console.log(`Saved valid GLB: ${OUT_PATH} (${buf.length} bytes)`);
      return;
    } catch (err) {
      lastErr = err;
      console.warn(`Failed ${url}: ${err.message}`);
    }
  }
  throw lastErr || new Error('All base model downloads failed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_ROOT = path.resolve(__dirname, '..', 'public', 'models');

// ---------------------------------------------------------------------------
// Minimal Pure-Node PNG Encoder (RGBA 8-bit)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function pngChunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function generateProceduralTextures() {
  const S = 256;

  // 1. Hex-weave biomechanical normal map (carbon_normal.png)
  const normBuf = Buffer.alloc(S * S * 4);
  const heights = new Float32Array(S * S);
  const hexHeight = (u, v) => {
    const scale = 16;
    const x = u * scale;
    const y = v * scale * 1.1547;
    const row = Math.floor(y);
    const fx = (x + (row % 2) * 0.5) % 1;
    const fy = y % 1;
    const dx = Math.abs(fx - 0.5) * 2;
    const dy = Math.abs(fy - 0.5) * 2;
    const d = Math.max(dx, dx * 0.5 + dy * 0.866);
    const bevel = Math.min(1, Math.max(0, (0.94 - d) * 4.5));
    const micro = 0.04 * Math.sin(u * Math.PI * 64) * Math.cos(v * Math.PI * 64);
    return bevel + micro;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      heights[y * S + x] = hexHeight(x / S, y / S);
    }
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const hL = heights[y * S + ((x - 1 + S) % S)];
      const hR = heights[y * S + ((x + 1) % S)];
      const hD = heights[((y - 1 + S) % S) * S + x];
      const hU = heights[((y + 1) % S) * S + x];
      let nx = (hL - hR) * 2.2;
      let ny = (hD - hU) * 2.2;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const idx = (y * S + x) * 4;
      normBuf[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normBuf[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normBuf[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normBuf[idx + 3] = 255;
    }
  }

  // 2. Brushed metallic-roughness map with panel seams (carapace_mr.png)
  // glTF: G = roughness, B = metalness
  const mrBuf = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const brush = (Math.sin(y * 1.9 + Math.sin(x * 0.13) * 3.0) * 0.5 + 0.5) * 0.08
        + (Math.sin(x * 0.7 + y * 0.21) * 0.5 + 0.5) * 0.04;
      const seamX = Math.abs(((u * 4) % 1) - 0.5) > 0.485;
      const seamY = Math.abs(((v * 4) % 1) - 0.5) > 0.488;
      const diag = Math.abs((((u + v) * 2) % 1) - 0.5) > 0.492;
      const isSeam = seamX || seamY || diag;
      const rough = isSeam ? 0.85 : Math.min(1, Math.max(0.18, 0.28 + brush));
      const metal = isSeam ? 0.15 : 0.92;
      const idx = (y * S + x) * 4;
      mrBuf[idx] = 255;
      mrBuf[idx + 1] = Math.round(rough * 255);
      mrBuf[idx + 2] = Math.round(metal * 255);
      mrBuf[idx + 3] = 255;
    }
  }

  // 3. Glowing Orokin/arcane energy circuit veins (circuit_emissive.png)
  const emBuf = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const wave1 = Math.abs(Math.sin((u * 3 + Math.sin(v * Math.PI * 4) * 0.08) * Math.PI * 2));
      const wave2 = Math.abs(Math.sin((v * 5 - Math.cos(u * Math.PI * 2) * 0.06) * Math.PI * 2));
      const line1 = Math.pow(Math.max(0, 1 - wave1 * 18), 2.5);
      const line2 = Math.pow(Math.max(0, 1 - wave2 * 22), 3.0);
      const pulse = 0.72 + 0.28 * Math.sin((u + v) * Math.PI * 8);
      const node = Math.hypot(((u * 6) % 1) - 0.5, ((v * 6) % 1) - 0.5) < 0.08 ? 1.0 : 0.0;
      const val = Math.min(1, (line1 * 0.9 + line2 * 0.55 + node * 0.85) * pulse);
      const idx = (y * S + x) * 4;
      emBuf[idx] = Math.round(val * 255);
      emBuf[idx + 1] = Math.round(val * 255);
      emBuf[idx + 2] = Math.round(val * 255);
      emBuf[idx + 3] = 255;
    }
  }

  return {
    carbonNormal: encodePNG(S, S, normBuf),
    carapaceMR: encodePNG(S, S, mrBuf),
    circuitEmissive: encodePNG(S, S, emBuf)
  };
}

// ---------------------------------------------------------------------------
// Vector / Matrix / Geometry Math Helpers
// ---------------------------------------------------------------------------
const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp3 = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t
];

function evalCubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const tt = t * t, uu = u * u;
  const uuu = uu * u, ttt = tt * t;
  return [
    uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
    uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
    uuu * p0[2] + 3 * uu * t * p1[2] + 3 * u * tt * p2[2] + ttt * p3[2]
  ];
}

function makeTransform(pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const [rx, ry, rz] = rot;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  // XYZ Euler -> rotation matrix
  const m00 = cy * cz;
  const m01 = sx * sy * cz - cx * sz;
  const m02 = cx * sy * cz + sx * sz;
  const m10 = cy * sz;
  const m11 = sx * sy * sz + cx * cz;
  const m12 = cx * sy * sz - sx * cz;
  const m20 = -sy;
  const m21 = sx * cy;
  const m22 = cx * cy;
  return {
    pos,
    scale,
    m: [m00, m01, m02, m10, m11, m12, m20, m21, m22],
    transformPoint(p) {
      const px = p[0] * scale[0], py = p[1] * scale[1], pz = p[2] * scale[2];
      return [
        m00 * px + m01 * py + m02 * pz + pos[0],
        m10 * px + m11 * py + m12 * pz + pos[1],
        m20 * px + m21 * py + m22 * pz + pos[2]
      ];
    },
    transformNormal(n) {
      const nx = n[0] / (scale[0] || 1), ny = n[1] / (scale[1] || 1), nz = n[2] / (scale[2] || 1);
      return norm([
        m00 * nx + m01 * ny + m02 * nz,
        m10 * nx + m11 * ny + m12 * nz,
        m20 * nx + m21 * ny + m22 * nz
      ]);
    }
  };
}

class MeshData {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.indices = [];
  }
  addVertex(p, n, uv = [0, 0]) {
    const idx = this.positions.length / 3;
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    this.uvs.push(uv[0], uv[1]);
    return idx;
  }
  addTri(a, b, c) {
    this.indices.push(a, b, c);
  }
  addQuad(a, b, c, d) {
    this.indices.push(a, b, c, a, c, d);
  }
  recomputeNormals() {
    const nrm = new Float32Array(this.positions.length);
    for (let i = 0; i < this.indices.length; i += 3) {
      const ia = this.indices[i] * 3;
      const ib = this.indices[i + 1] * 3;
      const ic = this.indices[i + 2] * 3;
      const ax = this.positions[ia], ay = this.positions[ia + 1], az = this.positions[ia + 2];
      const bx = this.positions[ib] - ax, by = this.positions[ib + 1] - ay, bz = this.positions[ib + 2] - az;
      const cx = this.positions[ic] - ax, cy = this.positions[ic + 1] - ay, cz = this.positions[ic + 2] - az;
      const nx = by * cz - bz * cy;
      const ny = bz * cx - bx * cz;
      const nz = bx * cy - by * cx;
      nrm[ia] += nx; nrm[ia + 1] += ny; nrm[ia + 2] += nz;
      nrm[ib] += nx; nrm[ib + 1] += ny; nrm[ib + 2] += nz;
      nrm[ic] += nx; nrm[ic + 1] += ny; nrm[ic + 2] += nz;
    }
    for (let i = 0; i < nrm.length; i += 3) {
      const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1;
      this.normals[i] = nrm[i] / l;
      this.normals[i + 1] = nrm[i + 1] / l;
      this.normals[i + 2] = nrm[i + 2] / l;
    }
    return this;
  }
  transform(pos, rot, scale) {
    const tf = makeTransform(pos, rot, scale);
    for (let i = 0; i < this.positions.length; i += 3) {
      const p = tf.transformPoint([this.positions[i], this.positions[i + 1], this.positions[i + 2]]);
      this.positions[i] = p[0]; this.positions[i + 1] = p[1]; this.positions[i + 2] = p[2];
      const n = tf.transformNormal([this.normals[i], this.normals[i + 1], this.normals[i + 2]]);
      this.normals[i] = n[0]; this.normals[i + 1] = n[1]; this.normals[i + 2] = n[2];
    }
    if (scale && scale[0] * scale[1] * scale[2] < 0) {
      // Fix winding order when mirrored
      for (let i = 0; i < this.indices.length; i += 3) {
        const tmp = this.indices[i + 1];
        this.indices[i + 1] = this.indices[i + 2];
        this.indices[i + 2] = tmp;
      }
    }
    return this;
  }
  merge(other) {
    const base = this.positions.length / 3;
    for (let i = 0; i < other.positions.length; i++) {
      this.positions.push(other.positions[i]);
      this.normals.push(other.normals[i]);
    }
    for (let i = 0; i < other.uvs.length; i++) this.uvs.push(other.uvs[i]);
    for (let i = 0; i < other.indices.length; i++) this.indices.push(other.indices[i] + base);
    return this;
  }
  clone() {
    const m = new MeshData();
    m.positions = this.positions.slice();
    m.normals = this.normals.slice();
    m.uvs = this.uvs.slice();
    m.indices = this.indices.slice();
    return m;
  }
}

// ---------------------------------------------------------------------------
// High-Detail Sculpted Surface Primitives
// ---------------------------------------------------------------------------

// Cross-section generators returning array of [x, y] pairs (CCW)
function sectionCircle(segs = 12, rx = 1, ry = 1) {
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push([Math.cos(a) * rx, Math.sin(a) * ry]);
  }
  return pts;
}
function sectionDiamond(w = 1, t = 0.25) {
  return [[w, 0], [0, t], [-w, 0], [0, -t]];
}
function sectionFulleredBlade(w = 1, t = 0.22) {
  return [
    [w, 0],
    [w * 0.45, t],
    [w * 0.18, t * 0.52],
    [-w * 0.18, t * 0.52],
    [-w * 0.45, t],
    [-w, 0],
    [-w * 0.45, -t],
    [-w * 0.18, -t * 0.52],
    [w * 0.18, -t * 0.52],
    [w * 0.45, -t]
  ];
}
function sectionHex(rx = 1, ry = 1) {
  return sectionCircle(6, rx, ry);
}
function sectionChamferRect(w = 1, h = 0.5, ch = 0.15) {
  return [
    [w - ch, h], [-w + ch, h], [-w, h - ch], [-w, -h + ch],
    [-w + ch, -h], [w - ch, -h], [w, -h + ch], [w, h - ch]
  ];
}

/**
 * Revolved lathe surface from profile array of [radius, y]
 */
function buildLathe(profile, segments = 24, angleStart = 0, angleLen = Math.PI * 2, capEnds = true) {
  const m = new MeshData();
  const closed = Math.abs(angleLen - Math.PI * 2) < 1e-4;
  const cols = segments + 1;
  const rows = profile.length;
  for (let r = 0; r < rows; r++) {
    const [rad, y] = profile[r];
    const v = r / Math.max(1, rows - 1);
    for (let s = 0; s <= segments; s++) {
      const u = s / segments;
      const a = angleStart + u * angleLen;
      const p = [Math.cos(a) * rad, y, Math.sin(a) * rad];
      m.addVertex(p, [Math.cos(a), 0, Math.sin(a)], [u * 2, v]);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = a + cols + 1;
      const d = a + cols;
      m.addQuad(a, d, c, b);
    }
  }
  if (capEnds && closed && rows >= 2) {
    if (profile[0][0] > 1e-4) {
      const center = m.addVertex([0, profile[0][1], 0], [0, -1, 0], [0.5, 0.5]);
      for (let s = 0; s < segments; s++) m.addTri(center, s, s + 1);
    }
    const last = profile[rows - 1];
    if (last[0] > 1e-4) {
      const center = m.addVertex([0, last[1], 0], [0, 1, 0], [0.5, 0.5]);
      const base = (rows - 1) * cols;
      for (let s = 0; s < segments; s++) m.addTri(center, base + s + 1, base + s);
    }
  }
  return m.recomputeNormals();
}

/**
 * Sweeps a 2D cross-section along a cubic Bezier curve with tapered scale & twist
 */
function buildSweptCurve(pts, section, options = {}) {
  const {
    steps = 16,
    scaleFn = (t) => [1, 1],
    twistFn = () => 0,
    capStart = true,
    capEnd = true,
    upHint = [0, 1, 0],
    flatNormals = false
  } = options;

  const isBezier = pts.length === 4 && !options.polyline;
  const pathPts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (isBezier) {
      pathPts.push(evalCubicBezier(pts[0], pts[1], pts[2], pts[3], t));
    } else {
      const seg = t * (pts.length - 1);
      const i0 = Math.min(pts.length - 2, Math.floor(seg));
      pathPts.push(lerp3(pts[i0], pts[i0 + 1], seg - i0));
    }
  }

  const m = new MeshData();
  const S = section.length;
  const cols = S + 1;

  let prevN = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = pathPts[i];
    const pPrev = pathPts[Math.max(0, i - 1)];
    const pNext = pathPts[Math.min(steps, i + 1)];
    const tangent = norm(sub(pNext, pPrev));
    let right;
    if (!prevN) {
      let h = upHint;
      if (Math.abs(dot(tangent, h)) > 0.92) h = [0, 0, 1];
      right = norm(cross(tangent, h));
    } else {
      // Parallel transport to prevent twist flip
      const proj = sub(prevN, mul(tangent, dot(prevN, tangent)));
      right = len(proj) > 1e-4 ? norm(proj) : norm(cross(tangent, [0, 0, 1]));
    }
    prevN = right;
    const up = norm(cross(right, tangent));

    const sc = scaleFn(t);
    const sx = Array.isArray(sc) ? sc[0] : sc;
    const sy = Array.isArray(sc) ? sc[1] : sc;
    const tw = twistFn(t);
    const ctw = Math.cos(tw), stw = Math.sin(tw);

    for (let j = 0; j <= S; j++) {
      const sec = section[j % S];
      const lx = sec[0] * sx;
      const ly = sec[1] * sy;
      const rx = lx * ctw - ly * stw;
      const ry = lx * stw + ly * ctw;
      const wp = add(p, add(mul(right, rx), mul(up, ry)));
      m.addVertex(wp, [0, 1, 0], [j / S, t]);
    }
  }

  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < S; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols + 1;
      const d = a + cols;
      m.addQuad(a, b, c, d);
    }
  }

  if (capStart) {
    const cIdx = m.addVertex(pathPts[0], [0, -1, 0], [0.5, 0.5]);
    for (let j = 0; j < S; j++) m.addTri(cIdx, j + 1, j);
  }
  if (capEnd) {
    const cIdx = m.addVertex(pathPts[steps], [0, 1, 0], [0.5, 0.5]);
    const base = steps * cols;
    for (let j = 0; j < S; j++) m.addTri(cIdx, base + j, base + j + 1);
  }

  if (flatNormals) {
    return makeFlatShaded(m);
  }
  return m.recomputeNormals();
}

function makeFlatShaded(m) {
  const fm = new MeshData();
  for (let i = 0; i < m.indices.length; i += 3) {
    const ia = m.indices[i], ib = m.indices[i + 1], ic = m.indices[i + 2];
    const pa = [m.positions[ia * 3], m.positions[ia * 3 + 1], m.positions[ia * 3 + 2]];
    const pb = [m.positions[ib * 3], m.positions[ib * 3 + 1], m.positions[ib * 3 + 2]];
    const pc = [m.positions[ic * 3], m.positions[ic * 3 + 1], m.positions[ic * 3 + 2]];
    const n = norm(cross(sub(pb, pa), sub(pc, pa)));
    const a = fm.addVertex(pa, n, [m.uvs[ia * 2], m.uvs[ia * 2 + 1]]);
    const b = fm.addVertex(pb, n, [m.uvs[ib * 2], m.uvs[ib * 2 + 1]]);
    const c = fm.addVertex(pc, n, [m.uvs[ic * 2], m.uvs[ic * 2 + 1]]);
    fm.addTri(a, b, c);
  }
  return fm;
}

/**
 * Curved spherical-shell carapace armor plate with beveled solid thickness
 */
function buildArmorShell(radius, thickness, phiStart, phiLen, thetaStart, thetaLen, segU = 14, segV = 10, bulgeFn = null) {
  const m = new MeshData();
  const cols = segU + 1;
  const ring = (segU + 1) * (segV + 1);
  const sample = (u, v, dr) => {
    const phi = phiStart + u * phiLen;
    const theta = thetaStart + v * thetaLen;
    const edgeFade = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
    const bulge = bulgeFn ? bulgeFn(u, v) : 0;
    const r = radius + dr * (0.28 + 0.72 * Math.pow(edgeFade, 0.35)) + bulge;
    return [
      r * Math.sin(theta) * Math.sin(phi),
      r * Math.cos(theta),
      r * Math.sin(theta) * Math.cos(phi)
    ];
  };
  // Outer surface
  for (let v = 0; v <= segV; v++) {
    for (let u = 0; u <= segU; u++) {
      m.addVertex(sample(u / segU, v / segV, thickness * 0.5), [0, 1, 0], [u / segU, v / segV]);
    }
  }
  // Inner surface
  for (let v = 0; v <= segV; v++) {
    for (let u = 0; u <= segU; u++) {
      m.addVertex(sample(u / segU, v / segV, -thickness * 0.5), [0, -1, 0], [u / segU, v / segV]);
    }
  }
  for (let v = 0; v < segV; v++) {
    for (let u = 0; u < segU; u++) {
      const a = v * cols + u, b = a + 1, c = a + cols + 1, d = a + cols;
      m.addQuad(a, b, c, d);
      m.addQuad(ring + a, ring + d, ring + c, ring + b);
    }
  }
  // Side walls stitching outer and inner
  for (let u = 0; u < segU; u++) {
    m.addQuad(u, ring + u, ring + u + 1, u + 1);
    const b0 = segV * cols + u;
    m.addQuad(b0, b0 + 1, ring + b0 + 1, ring + b0);
  }
  for (let v = 0; v < segV; v++) {
    const l0 = v * cols, l1 = (v + 1) * cols;
    m.addQuad(l0, l1, ring + l1, ring + l0);
    const r0 = v * cols + segU, r1 = (v + 1) * cols + segU;
    m.addQuad(r0, ring + r0, ring + r1, r1);
  }
  return m.recomputeNormals();
}

/**
 * Faceted void crystal prism (sharp metallic/emissive look)
 */
function buildCrystal(radius = 0.08, height = 0.28, sides = 6) {
  const m = new MeshData();
  const top = [0, height * 0.58, 0];
  const bot = [0, -height * 0.42, 0];
  const ringHi = [];
  const ringLo = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const rScale = 0.88 + 0.2 * ((i % 2) ? 1 : 0);
    ringHi.push([Math.cos(a) * radius * rScale, height * 0.14, Math.sin(a) * radius * rScale]);
    ringLo.push([Math.cos(a + 0.18) * radius * 0.72 * rScale, -height * 0.14, Math.sin(a + 0.18) * radius * 0.72 * rScale]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const a = m.addVertex(top, [0, 1, 0], [0.5, 1]);
    const b = m.addVertex(ringHi[j], [0, 1, 0], [1, 0.6]);
    const c = m.addVertex(ringHi[i], [0, 1, 0], [0, 0.6]);
    m.addTri(a, b, c);
    const d = m.addVertex(ringHi[i], [0, 0, 1], [0, 0.6]);
    const e = m.addVertex(ringHi[j], [0, 0, 1], [1, 0.6]);
    const f = m.addVertex(ringLo[j], [0, 0, 1], [1, 0.35]);
    const g = m.addVertex(ringLo[i], [0, 0, 1], [0, 0.35]);
    m.addQuad(d, e, f, g);
    const h = m.addVertex(ringLo[i], [0, -1, 0], [0, 0.35]);
    const k = m.addVertex(ringLo[j], [0, -1, 0], [1, 0.35]);
    const l = m.addVertex(bot, [0, -1, 0], [0.5, 0]);
    m.addTri(h, k, l);
  }
  return makeFlatShaded(m);
}

/**
 * Fluted beveled box / chamfered armor plate
 */
function buildChamferBox(w, h, d, ch = 0.015) {
  const sec = sectionChamferRect(w * 0.5, d * 0.5, Math.min(ch, Math.min(w, d) * 0.35));
  return buildSweptCurve(
    [[0, -h * 0.5, 0], [0, h * 0.5, 0]],
    sec,
    { steps: 2, polyline: true, scaleFn: () => [1, 1], flatNormals: true }
  );
}

/**
 * Partial or full torus / fluted ring arc
 */
function buildRing(radius, tubeR, arcLen = Math.PI * 2, segU = 32, segV = 12, sectionScale = [1, 1], fluted = false) {
  const m = new MeshData();
  const cols = segV + 1;
  for (let i = 0; i <= segU; i++) {
    const u = i / segU;
    const a = u * arcLen - arcLen * 0.5;
    const ca = Math.cos(a), sa = Math.sin(a);
    const rMod = fluted ? 1 + 0.14 * Math.sin(a * 16) : 1;
    for (let j = 0; j <= segV; j++) {
      const v = j / segV;
      const b = v * Math.PI * 2;
      const cb = Math.cos(b), sb = Math.sin(b);
      const rr = radius + tubeR * rMod * cb * sectionScale[0];
      const p = [ca * rr, sa * rr, tubeR * rMod * sb * sectionScale[1]];
      m.addVertex(p, [ca * cb, sa * cb, sb], [u * 3, v]);
    }
  }
  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols + 1, d = a + cols;
      m.addQuad(a, d, c, b);
    }
  }
  return m.recomputeNormals();
}

/**
 * Sculpted visor/helmet base ellipsoid
 */
function buildSculptedHelm(rx = 0.115, ry = 0.14, rz = 0.135) {
  const profile = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const theta = t * Math.PI;
    const y = Math.cos(theta) * ry;
    const r = Math.sin(theta) * rx;
    // Slight angular taper at chin
    const taper = y < 0 ? 1 + y * 1.4 : 1;
    profile.push([Math.max(0.002, r * Math.max(0.45, taper)), y]);
  }
  const m = buildLathe(profile, 22, 0, Math.PI * 2, false);
  // Elongate back-to-front (+Z forward)
  for (let i = 0; i < m.positions.length; i += 3) {
    const z = m.positions[i + 2] * (rz / rx);
    const y = m.positions[i + 1];
    // Pull brow slightly forward
    const brow = y > 0.01 && y < 0.06 && z > 0 ? 0.016 : 0;
    m.positions[i + 2] = z + brow - (y > 0.02 ? 0.01 : 0);
  }
  return m.recomputeNormals();
}

function mirrorX(mesh) {
  return mesh.clone().transform([0, 0, 0], [0, 0, 0], [-1, 1, 1]);
}

// ---------------------------------------------------------------------------
// GLB Binary Exporter with Embedded PNG PBR Textures & Named Hierarchy
// ---------------------------------------------------------------------------
const MATERIAL_DEFS = [
  { name: 'Mat_Primary',   baseColor: [0.88, 0.90, 0.94, 1], metallic: 0.42, roughness: 0.30, useMR: true,  useNorm: true,  emissive: null },
  { name: 'Mat_Secondary', baseColor: [0.16, 0.18, 0.24, 1], metallic: 0.32, roughness: 0.46, useMR: true,  useNorm: true,  emissive: null },
  { name: 'Mat_Tertiary',  baseColor: [0.28, 0.32, 0.42, 1], metallic: 0.58, roughness: 0.28, useMR: true,  useNorm: false, emissive: null },
  { name: 'Mat_Metallic',  baseColor: [0.94, 0.78, 0.36, 1], metallic: 0.96, roughness: 0.15, useMR: false, useNorm: false, emissive: null },
  { name: 'Mat_Energy',    baseColor: [0.18, 0.92, 1.00, 1], metallic: 0.10, roughness: 0.12, useMR: false, useNorm: false, emissive: [0.22, 0.92, 1.0] }
];
const MAT_INDEX = Object.fromEntries(MATERIAL_DEFS.map((m, i) => [m.name, i]));

class GLBBuilder {
  constructor(textures) {
    this.textures = textures;
    this.nodes = [];
    this.meshes = [];
    this.accessors = [];
    this.bufferViews = [];
    this.chunks = [];
    this.byteLength = 0;

    // Pack the 3 shared PNG textures once per GLB
    this.images = [];
    this.texList = [];
    const addImg = (buf, name) => {
      const bv = this.addBytes(buf, null);
      const imgIdx = this.images.length;
      this.images.push({ bufferView: bv, mimeType: 'image/png', name });
      const texIdx = this.texList.length;
      this.texList.push({ source: imgIdx, sampler: 0 });
      return texIdx;
    };
    this.normTexIdx = addImg(textures.carbonNormal, 'carbon_normal');
    this.mrTexIdx = addImg(textures.carapaceMR, 'carapace_mr');
    this.emTexIdx = addImg(textures.circuitEmissive, 'circuit_emissive');
  }

  align4() {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad > 0) {
      this.chunks.push(Buffer.alloc(pad));
      this.byteLength += pad;
    }
  }

  addBytes(buf, target = null) {
    this.align4();
    const offset = this.byteLength;
    this.chunks.push(buf);
    this.byteLength += buf.length;
    const bv = { buffer: 0, byteOffset: offset, byteLength: buf.length };
    if (target) bv.target = target;
    const idx = this.bufferViews.length;
    this.bufferViews.push(bv);
    return idx;
  }

  addAccessor(typedArray, componentType, count, type, minMax = false, target = 34962) {
    const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const bvIdx = this.addBytes(buf, target);
    const acc = { bufferView: bvIdx, componentType, count, type };
    if (minMax && type === 'VEC3') {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < typedArray.length; i += 3) {
        if (typedArray[i] < min[0]) min[0] = typedArray[i];
        if (typedArray[i + 1] < min[1]) min[1] = typedArray[i + 1];
        if (typedArray[i + 2] < min[2]) min[2] = typedArray[i + 2];
        if (typedArray[i] > max[0]) max[0] = typedArray[i];
        if (typedArray[i + 1] > max[1]) max[1] = typedArray[i + 1];
        if (typedArray[i + 2] > max[2]) max[2] = typedArray[i + 2];
      }
      acc.min = min;
      acc.max = max;
    }
    const idx = this.accessors.length;
    this.accessors.push(acc);
    return idx;
  }

  /**
   * Add a named node containing one or more { mesh: MeshData, mat: 'Mat_Primary' } parts
   */
  addNode(name, parts, translation = [0, 0, 0], rotation = null) {
    // Group primitives by material for efficiency
    const byMat = new Map();
    for (const p of parts) {
      if (!p || !p.mesh || p.mesh.indices.length === 0) continue;
      if (!byMat.has(p.mat)) byMat.set(p.mat, new MeshData());
      byMat.get(p.mat).merge(p.mesh);
    }
    const primitives = [];
    for (const [matName, md] of byMat.entries()) {
      const posArr = new Float32Array(md.positions);
      const nrmArr = new Float32Array(md.normals);
      const uvArr = new Float32Array(md.uvs);
      const use32 = md.positions.length / 3 > 65535;
      const idxArr = use32 ? new Uint32Array(md.indices) : new Uint16Array(md.indices);
      primitives.push({
        attributes: {
          POSITION: this.addAccessor(posArr, 5126, posArr.length / 3, 'VEC3', true, 34962),
          NORMAL: this.addAccessor(nrmArr, 5126, nrmArr.length / 3, 'VEC3', false, 34962),
          TEXCOORD_0: this.addAccessor(uvArr, 5126, uvArr.length / 2, 'VEC2', false, 34962)
        },
        indices: this.addAccessor(idxArr, use32 ? 5125 : 5123, idxArr.length, 'SCALAR', false, 34963),
        material: MAT_INDEX[matName] ?? 0
      });
    }
    const meshIdx = this.meshes.length;
    this.meshes.push({ name, primitives });
    const node = { name, mesh: meshIdx };
    if (translation[0] !== 0 || translation[1] !== 0 || translation[2] !== 0) {
      node.translation = translation;
    }
    if (rotation) node.rotation = rotation;
    this.nodes.push(node);
    return this.nodes.length - 1;
  }

  buildGLB() {
    this.align4();
    const binBuf = Buffer.concat(this.chunks);
    const materials = MATERIAL_DEFS.map((d) => {
      const pbr = {
        baseColorFactor: d.baseColor,
        metallicFactor: d.metallic,
        roughnessFactor: d.roughness
      };
      if (d.useMR) pbr.metallicRoughnessTexture = { index: this.mrTexIdx };
      const mat = { name: d.name, pbrMetallicRoughness: pbr, doubleSided: true };
      if (d.useNorm) mat.normalTexture = { index: this.normTexIdx, scale: 0.45 };
      if (d.emissive) {
        mat.emissiveFactor = d.emissive;
        mat.emissiveTexture = { index: this.emTexIdx };
      }
      return mat;
    });

    const gltf = {
      asset: { version: '2.0', generator: 'Aetherframe Procedural PBR Sculptor' },
      scene: 0,
      scenes: [{ nodes: this.nodes.map((_, i) => i) }],
      nodes: this.nodes,
      meshes: this.meshes,
      materials,
      samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
      images: this.images,
      textures: this.texList,
      accessors: this.accessors,
      bufferViews: this.bufferViews,
      buffers: [{ byteLength: binBuf.length }]
    };

    let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
    const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
    if (jsonPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

    const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546C67, 0); // glTF
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(totalLen, 8);

    const jsonHead = Buffer.alloc(8);
    jsonHead.writeUInt32LE(jsonBuf.length, 0);
    jsonHead.writeUInt32LE(0x4E4F534A, 4); // JSON

    const binHead = Buffer.alloc(8);
    binHead.writeUInt32LE(binBuf.length, 0);
    binHead.writeUInt32LE(0x004E4942, 4); // BIN

    return Buffer.concat([header, jsonHead, jsonBuf, binHead, binBuf]);
  }
}

function saveGLB(relPath, textures, buildFn) {
  const full = path.join(OUT_ROOT, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const b = new GLBBuilder(textures);
  buildFn(b);
  const buf = b.buildGLB();
  fs.writeFileSync(full, buf);
  console.log(`Generated ${relPath} (${(buf.length / 1024).toFixed(1)} KB, ${b.nodes.length} nodes)`);
}

// ===========================================================================
// 1. UNIQUE CLASS SILHOUETTE KITS (public/models/classes/)
// ===========================================================================

function buildKnightKit(b) {
  // Valkyrion — Aegis Knight (Excalibur-Prime inspired paladin helm, chevron reactor chest, tassets)
  const head = [
    { mat: 'Mat_Primary', mesh: buildSculptedHelm(0.112, 0.145, 0.138) },
    // Swept dorsal paladin crest fin
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0, 0.04, 0.135], [0, 0.17, 0.10], [0, 0.27, -0.05], [0, 0.19, -0.19]],
      sectionDiamond(0.016, 0.052),
      { steps: 18, scaleFn: (t) => [0.55 + 0.55 * Math.sin(t * Math.PI), 0.65 + 0.6 * Math.sin(t * Math.PI)], upHint: [1, 0, 0] }
    ) },
    // Glowing crest energy slit
    { mat: 'Mat_Energy', mesh: buildSweptCurve(
      [[0, 0.05, 0.14], [0, 0.16, 0.11], [0, 0.24, -0.02], [0, 0.18, -0.13]],
      sectionDiamond(0.008, 0.028),
      { steps: 14, scaleFn: (t) => [0.9 * Math.sin(t * Math.PI * 0.9 + 0.1), 1.0], upHint: [1, 0, 0] }
    ) },
    // Forehead Orokin golden halo V-crest
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0, 0.06, 0.148], [0.07, 0.09, 0.115], [0.11, 0.16, 0.02], [0.095, 0.21, -0.08]],
      sectionDiamond(0.012, 0.022), { steps: 14, scaleFn: (t) => [1 - 0.5 * t, 1 - 0.5 * t] }
    ) },
    { mat: 'Mat_Metallic', mesh: mirrorX(buildSweptCurve(
      [[0, 0.06, 0.148], [0.07, 0.09, 0.115], [0.11, 0.16, 0.02], [0.095, 0.21, -0.08]],
      sectionDiamond(0.012, 0.022), { steps: 14, scaleFn: (t) => [1 - 0.5 * t, 1 - 0.5 * t] }
    )) },
    // Visor slit & mandibular plates
    { mat: 'Mat_Energy', mesh: buildArmorShell(0.132, 0.012, -0.58, 1.16, 1.24, 0.16, 14, 4) },
    { mat: 'Mat_Secondary', mesh: buildArmorShell(0.125, 0.022, -0.68, 1.36, 1.62, 0.65, 14, 6) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0.078, -0.03, 0.095], [0.112, -0.01, 0.04], [0.105, 0.03, -0.06]],
      sectionHex(0.014, 0.01), { steps: 10, scaleFn: (t) => [1 - 0.35 * t, 1 - 0.35 * t] }
    ) },
    { mat: 'Mat_Metallic', mesh: mirrorX(buildSweptCurve(
      [[0.078, -0.03, 0.095], [0.112, -0.01, 0.04], [0.105, 0.03, -0.06]],
      sectionHex(0.014, 0.01), { steps: 10, scaleFn: (t) => [1 - 0.35 * t, 1 - 0.35 * t] }
    )) }
  ];
  b.addNode('Head', head);

  // Chevron reactor breastplate + dorsal spine stabilizer
  const chest = [
    { mat: 'Mat_Primary', mesh: buildArmorShell(0.21, 0.038, -0.95, 1.9, 1.05, 0.92, 16, 10, (u, v) => Math.sin(u * Math.PI) * 0.026).transform([0, 0.03, -0.02], [0, 0, 0], [1.05, 1.08, 0.9]) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0, -0.04, 0.195], [0.09, 0.06, 0.18], [0.17, 0.16, 0.11]],
      sectionDiamond(0.022, 0.018), { steps: 12, scaleFn: (t) => [1.1 - 0.4 * t, 1] }
    ) },
    { mat: 'Mat_Metallic', mesh: mirrorX(buildSweptCurve(
      [[0, -0.04, 0.195], [0.09, 0.06, 0.18], [0.17, 0.16, 0.11]],
      sectionDiamond(0.022, 0.018), { steps: 12, scaleFn: (t) => [1.1 - 0.4 * t, 1] }
    )) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.056, 0.012, Math.PI * 2, 24, 10).transform([0, 0.08, 0.185], [0.18, 0, 0]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.034, 0.09, 6).transform([0, 0.08, 0.188], [0.18, 0, 0]) },
    // Back reactor fins
    { mat: 'Mat_Secondary', mesh: buildChamferBox(0.22, 0.30, 0.09, 0.02).transform([0, 0.05, -0.145]) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0.07, -0.08, -0.17], [0.11, 0.10, -0.22], [0.16, 0.27, -0.20]],
      sectionDiamond(0.018, 0.035), { steps: 10, scaleFn: (t) => [0.7 + 0.5 * Math.sin(t * Math.PI), 1 - 0.4 * t] }
    ) },
    { mat: 'Mat_Metallic', mesh: mirrorX(buildSweptCurve(
      [[0.07, -0.08, -0.17], [0.11, 0.10, -0.22], [0.16, 0.27, -0.20]],
      sectionDiamond(0.018, 0.035), { steps: 10, scaleFn: (t) => [0.7 + 0.5 * Math.sin(t * Math.PI), 1 - 0.4 * t] }
    )) },
    { mat: 'Mat_Energy', mesh: buildChamferBox(0.028, 0.24, 0.03, 0.006).transform([0, 0.06, -0.195]) }
  ];
  b.addNode('Chest', chest);

  // Articulated crusader hip tassets & belt
  const hipSkirt = [
    { mat: 'Mat_Metallic', mesh: buildRing(0.185, 0.018, Math.PI * 2, 24, 8, [0.7, 1.3]).transform([0, 0.05, 0], [Math.PI / 2, 0, 0], [1.06, 0.78, 1]) },
    { mat: 'Mat_Metallic', mesh: buildCrystal(0.03, 0.07, 6).transform([0, 0.05, 0.155]) },
    // Left & Right tasset plates
    { mat: 'Mat_Primary', mesh: buildChamferBox(0.14, 0.34, 0.026, 0.012).transform([0.19, -0.12, 0.02], [0, 0, 0.18]) },
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.15, 0.036, 0.032, 0.008).transform([0.215, -0.26, 0.02], [0, 0, 0.18]) },
    { mat: 'Mat_Primary', mesh: buildChamferBox(0.14, 0.34, 0.026, 0.012).transform([-0.19, -0.12, 0.02], [0, 0, -0.18]) },
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.15, 0.036, 0.032, 0.008).transform([-0.215, -0.26, 0.02], [0, 0, -0.18]) },
    // Front tabard pennant
    { mat: 'Mat_Secondary', mesh: buildSweptCurve(
      [[0, 0.03, 0.15], [0, -0.14, 0.17], [0, -0.34, 0.15], [0, -0.46, 0.12]],
      sectionChamferRect(0.068, 0.012, 0.004), { steps: 10, scaleFn: (t) => [1 - 0.35 * t, 1] }
    ) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0, -0.02, 0.162], [0, -0.22, 0.178], [0, -0.42, 0.14]],
      sectionDiamond(0.015, 0.01), { steps: 8, scaleFn: (t) => [1 - 0.4 * t, 1] }
    ) }
  ];
  b.addNode('HipSkirt', hipSkirt);
}

function buildSorcererKit(b) {
  // Aetherion — Void Sorcerer (crescent archon crown, floating rune collar, warlock tails, astrolabe wrist rings, back halo)
  const hornR = buildSweptCurve(
    [[0.075, 0.06, 0.05], [0.16, 0.16, 0.02], [0.22, 0.28, -0.06], [0.14, 0.38, -0.14]],
    sectionHex(0.026, 0.018),
    { steps: 18, scaleFn: (t) => [1.1 * (1 - 0.78 * t), 1 - 0.72 * t], twistFn: (t) => t * 1.4 }
  );
  const head = [
    { mat: 'Mat_Primary', mesh: buildSculptedHelm(0.105, 0.15, 0.128) },
    { mat: 'Mat_Metallic', mesh: hornR },
    { mat: 'Mat_Metallic', mesh: mirrorX(hornR) },
    // Tall sweeping archon tiara frame
    { mat: 'Mat_Secondary', mesh: buildRing(0.145, 0.014, Math.PI * 1.25, 22, 8).transform([0, 0.11, -0.01], [0.25, 0, Math.PI * 0.5]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.032, 0.11, 6).transform([0, 0.24, 0.07], [0.2, 0, 0]) },
    // Third eye void crystal
    { mat: 'Mat_Energy', mesh: buildCrystal(0.022, 0.06, 6).transform([0, 0.065, 0.125], [Math.PI * 0.12, 0, 0]) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.032, 0.006, Math.PI * 2, 18, 6).transform([0, 0.065, 0.12], [0.12, 0, 0]) },
    // Floating crown needles
    { mat: 'Mat_Metallic', mesh: buildSweptCurve([[0, 0.12, 0.06], [0, 0.24, 0.04], [0, 0.35, -0.03]], sectionDiamond(0.014, 0.014), { steps: 10, scaleFn: (t) => [1 - 0.7 * t, 1 - 0.7 * t] }) }
  ];
  b.addNode('Head', head);

  // Levitating rune-collar mantle + back floating celestial halo sigil
  const chest = [
    { mat: 'Mat_Secondary', mesh: buildArmorShell(0.20, 0.03, -0.95, 1.9, 1.05, 0.9, 16, 10).transform([0, 0.03, -0.02], [0, 0, 0], [0.96, 1.06, 0.88]) },
    // High swept archon collar
    { mat: 'Mat_Primary', mesh: buildSweptCurve(
      [[-0.20, 0.18, 0.06], [-0.14, 0.31, -0.10], [0.14, 0.31, -0.10], [0.20, 0.18, 0.06]],
      sectionDiamond(0.024, 0.065), { steps: 20, scaleFn: (t) => [0.6 + 0.6 * Math.sin(t * Math.PI), 0.55 + 0.75 * Math.sin(t * Math.PI)] }
    ) },
    { mat: 'Mat_Energy', mesh: buildRing(0.19, 0.007, Math.PI * 1.4, 24, 6).transform([0, 0.25, -0.03], [Math.PI * 0.42, 0, Math.PI * 0.5]) },
    // Chest arcane core
    { mat: 'Mat_Metallic', mesh: buildRing(0.062, 0.009, Math.PI * 2, 6, 8).transform([0, 0.07, 0.178], [0.12, 0, 0]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.036, 0.095, 8).transform([0, 0.07, 0.184]) },
    // Floating Orokin back halo sigil
    { mat: 'Mat_Metallic', mesh: buildRing(0.32, 0.012, Math.PI * 2, 36, 10, [0.8, 1.4], true).transform([0, 0.24, -0.24]) },
    { mat: 'Mat_Energy', mesh: buildRing(0.26, 0.007, Math.PI * 2, 32, 8).transform([0, 0.24, -0.25]) },
    // Radial halo crystal spokes
    ...[0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      return {
        mat: i % 2 === 0 ? 'Mat_Energy' : 'Mat_Metallic',
        mesh: buildCrystal(0.018, 0.11, 4).transform([Math.cos(a) * 0.37, 0.24 + Math.sin(a) * 0.37, -0.24], [0, 0, a - Math.PI / 2])
      };
    })
  ];
  b.addNode('Chest', chest);

  // Split warlock battle-robe tails
  const tailGeo = (side) => buildSweptCurve(
    [[side * 0.10, 0.04, -0.05], [side * 0.17, -0.22, -0.14], [side * 0.22, -0.52, -0.22], [side * 0.26, -0.78, -0.24]],
    sectionChamferRect(0.11, 0.014, 0.005),
    { steps: 14, scaleFn: (t) => [1 - 0.15 * t + 0.2 * Math.sin(t * Math.PI), 1] }
  );
  const hipSkirt = [
    { mat: 'Mat_Metallic', mesh: buildRing(0.175, 0.014, Math.PI * 2, 24, 8).transform([0, 0.04, 0], [Math.PI / 2, 0, 0], [1.04, 0.80, 1]) },
    { mat: 'Mat_Secondary', mesh: tailGeo(1) },
    { mat: 'Mat_Secondary', mesh: tailGeo(-1) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve([[0.12, -0.02, -0.04], [0.22, -0.35, -0.18], [0.28, -0.76, -0.23]], sectionDiamond(0.015, 0.01), { steps: 10, scaleFn: (t) => [1 - 0.3 * t, 1] }) },
    { mat: 'Mat_Metallic', mesh: mirrorX(buildSweptCurve([[0.12, -0.02, -0.04], [0.22, -0.35, -0.18], [0.28, -0.76, -0.23]], sectionDiamond(0.015, 0.01), { steps: 10, scaleFn: (t) => [1 - 0.3 * t, 1] })) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.022, 0.08, 6).transform([0.22, -0.18, 0.08], [0.1, 0, -0.3]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.022, 0.08, 6).transform([-0.22, -0.18, 0.08], [0.1, 0, 0.3]) }
  ];
  b.addNode('HipSkirt', hipSkirt);

  // Floating astrolabe spell rings around forearms
  const astro = [
    { mat: 'Mat_Metallic', mesh: buildRing(0.088, 0.007, Math.PI * 2, 24, 6).transform([0, -0.12, 0], [Math.PI * 0.48, 0.25, 0]) },
    { mat: 'Mat_Energy', mesh: buildRing(0.105, 0.004, Math.PI * 1.6, 20, 6).transform([0, -0.12, 0], [Math.PI * 0.42, -0.35, 0.4]) }
  ];
  b.addNode('GauntletL', astro);
  b.addNode('GauntletR', astro);
}

function buildRogueKit(b) {
  // Nyxaris — Phantom Rogue (armored stealth cowl, swept cyber-oni antennae, tri-optic visor, bandolier, katar fins, kunai holsters)
  const ear = buildSweptCurve(
    [[0.075, 0.06, -0.02], [0.11, 0.14, -0.14], [0.12, 0.22, -0.28]],
    sectionDiamond(0.014, 0.032), { steps: 12, scaleFn: (t) => [1 - 0.75 * t, 1 - 0.65 * t] }
  );
  const head = [
    { mat: 'Mat_Primary', mesh: buildSculptedHelm(0.102, 0.132, 0.13) },
    // Armored stealth hood / cowl shell draped back
    { mat: 'Mat_Secondary', mesh: buildArmorShell(0.145, 0.026, -2.0, 4.0, 0.12, 1.48, 18, 12, (u, v) => Math.sin(v * Math.PI) * 0.018).transform([0, 0.015, -0.028], [0, Math.PI, 0]) },
    // Cyber-oni swept antennae
    { mat: 'Mat_Metallic', mesh: ear },
    { mat: 'Mat_Metallic', mesh: mirrorX(ear) },
    // Tri-optic predator visor nodes
    { mat: 'Mat_Energy', mesh: buildCrystal(0.014, 0.036, 6).transform([0, 0.042, 0.126], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.013, 0.032, 6).transform([0.036, 0.022, 0.122], [Math.PI / 2, 0.25, 0]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.013, 0.032, 6).transform([-0.036, 0.022, 0.122], [Math.PI / 2, -0.25, 0]) },
    // Stealth respirator mouth guard
    { mat: 'Mat_Tertiary', mesh: buildChamferBox(0.085, 0.052, 0.045, 0.01).transform([0, -0.048, 0.105], [0.22, 0, 0]) }
  ];
  b.addNode('Head', head);

  // Asymmetric stealth bandolier harness with glowing plasma cells
  const chest = [
    { mat: 'Mat_Secondary', mesh: buildArmorShell(0.195, 0.024, -0.9, 1.8, 1.15, 0.78, 14, 8).transform([0, 0.02, -0.015], [0, 0, 0], [0.95, 1.0, 0.86]) },
    { mat: 'Mat_Tertiary', mesh: buildSweptCurve(
      [[-0.17, 0.19, 0.04], [-0.08, 0.10, 0.175], [0.06, -0.05, 0.17], [0.16, -0.17, 0.04]],
      sectionChamferRect(0.032, 0.014, 0.004), { steps: 14, scaleFn: () => [1, 1] }
    ) },
    // Glowing plasma cartridges along bandolier
    ...[0.2, 0.4, 0.6].map((t) => {
      const p = evalCubicBezier([-0.17, 0.19, 0.04], [-0.08, 0.10, 0.175], [0.06, -0.05, 0.17], [0.16, -0.17, 0.04], t);
      return { mat: 'Mat_Energy', mesh: buildCrystal(0.012, 0.055, 6).transform([p[0], p[1], p[2] + 0.016], [0, 0, -0.75]) };
    }),
    // Back ninja twin-sheath cross harness
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.036, 0.42, 0.024, 0.006).transform([0, 0.04, -0.16], [0, 0, 0.58]) },
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.036, 0.42, 0.024, 0.006).transform([0, 0.04, -0.17], [0, 0, -0.58]) }
  ];
  b.addNode('Chest', chest);

  // Bladed forearm katar fins
  const katar = [
    { mat: 'Mat_Tertiary', mesh: buildChamferBox(0.04, 0.22, 0.075, 0.01).transform([0.042, -0.11, -0.02]) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0.056, -0.02, -0.04], [0.085, -0.14, -0.13], [0.065, -0.26, -0.19]],
      sectionDiamond(0.008, 0.032), { steps: 10, scaleFn: (t) => [1, 1 - 0.8 * t] }
    ) },
    { mat: 'Mat_Energy', mesh: buildSweptCurve(
      [[0.058, -0.05, -0.05], [0.084, -0.16, -0.13], [0.066, -0.24, -0.17]],
      sectionDiamond(0.005, 0.014), { steps: 8, scaleFn: (t) => [1, 1 - 0.7 * t] }
    ) }
  ];
  b.addNode('GauntletR', katar);
  b.addNode('GauntletL', katar.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  // Thigh kunai holsters & waist belt
  const hipSkirt = [
    { mat: 'Mat_Tertiary', mesh: buildRing(0.175, 0.015, Math.PI * 2, 22, 8).transform([0, 0.03, 0], [Math.PI / 2, 0, 0], [1.02, 0.78, 1]) },
    ...[-0.08, 0, 0.08].map((dz, i) => ({
      mat: i === 1 ? 'Mat_Energy' : 'Mat_Metallic',
      mesh: buildCrystal(0.014, 0.14, 4).transform([0.19, -0.14, dz * 0.5], [0.25, 0, -0.18])
    })),
    ...[-0.08, 0, 0.08].map((dz, i) => ({
      mat: i === 1 ? 'Mat_Energy' : 'Mat_Metallic',
      mesh: buildCrystal(0.014, 0.14, 4).transform([-0.19, -0.14, dz * 0.5], [0.25, 0, 0.18])
    }))
  ];
  b.addNode('HipSkirt', hipSkirt);
}

// ===========================================================================
// 2. FOUR EQUIPPABLE 3D ARMOR SETS (public/models/armor/)
// Nodes: PauldronL, PauldronR, ChestArmor, GauntletL, GauntletR, GreaveL, GreaveR, Syandana
// ===========================================================================

function buildOrokinPrimeArmor(b) {
  const wing = [
    { mat: 'Mat_Primary', mesh: buildArmorShell(0.11, 0.024, -1.1, 2.2, 0.2, 1.4, 12, 8).transform([0.04, 0.02, 0], [0, 0, -0.45]) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0.02, 0.06, 0.02], [0.14, 0.14, -0.02], [0.26, 0.20, -0.12], [0.34, 0.18, -0.22]],
      sectionDiamond(0.016, 0.044), { steps: 14, scaleFn: (t) => [1 - 0.5 * t, 0.7 + 0.5 * Math.sin(t * Math.PI) - 0.35 * t] }
    ) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0.04, 0.02, 0.04], [0.15, 0.06, -0.02], [0.26, 0.09, -0.14]],
      sectionDiamond(0.012, 0.032), { steps: 12, scaleFn: (t) => [1 - 0.5 * t, 1 - 0.5 * t] }
    ) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.022, 0.08, 6).transform([0.12, 0.08, 0.01], [0, 0, -0.9]) }
  ];
  b.addNode('PauldronR', wing);
  b.addNode('PauldronL', wing.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  b.addNode('ChestArmor', [
    { mat: 'Mat_Metallic', mesh: buildRing(0.085, 0.012, Math.PI * 1.4, 24, 8).transform([0, 0.09, 0.195], [0.16, 0, -Math.PI * 0.7]) },
    { mat: 'Mat_Primary', mesh: buildSweptCurve([[0, 0.14, 0.19], [0, 0.02, 0.22], [0, -0.12, 0.17]], sectionDiamond(0.045, 0.016), { steps: 10, scaleFn: (t) => [1 - 0.65 * t, 1] }) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.026, 0.08, 6).transform([0, 0.08, 0.215]) }
  ]);

  const gauntlet = [
    { mat: 'Mat_Metallic', mesh: buildSweptCurve([[0.045, -0.04, 0], [0.068, -0.16, -0.02], [0.048, -0.25, -0.05]], sectionDiamond(0.018, 0.038), { steps: 10, scaleFn: (t) => [1 - 0.4 * t, 1 - 0.4 * t] }) },
    { mat: 'Mat_Primary', mesh: buildRing(0.06, 0.014, Math.PI * 2, 16, 6).transform([0, -0.14, 0], [Math.PI / 2, 0, 0]) }
  ];
  b.addNode('GauntletR', gauntlet);
  b.addNode('GauntletL', gauntlet.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  const greave = [
    { mat: 'Mat_Primary', mesh: buildArmorShell(0.082, 0.022, -0.85, 1.7, 0.6, 1.8, 12, 10).transform([0, -0.16, 0.02], [0, 0, 0], [1, 1.4, 1]) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve([[0, -0.04, 0.09], [0.06, -0.10, 0.06], [0.09, -0.18, -0.05]], sectionDiamond(0.012, 0.028), { steps: 10, scaleFn: (t) => [1 - 0.5 * t, 1 - 0.4 * t] }) },
    { mat: 'Mat_Metallic', mesh: mirrorX(buildSweptCurve([[0, -0.04, 0.09], [0.06, -0.10, 0.06], [0.09, -0.18, -0.05]], sectionDiamond(0.012, 0.028), { steps: 10, scaleFn: (t) => [1 - 0.5 * t, 1 - 0.4 * t] })) }
  ];
  b.addNode('GreaveR', greave);
  b.addNode('GreaveL', greave.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  // Levitating Orokin golden spine-halo Syandana
  b.addNode('Syandana', [
    { mat: 'Mat_Metallic', mesh: buildRing(0.28, 0.016, Math.PI * 1.55, 34, 10, [0.7, 1.5], true).transform([0, 0.14, -0.25], [0, 0, -Math.PI * 0.275]) },
    { mat: 'Mat_Energy', mesh: buildRing(0.23, 0.008, Math.PI * 1.35, 28, 8).transform([0, 0.14, -0.26], [0, 0, -Math.PI * 0.175]) },
    { mat: 'Mat_Primary', mesh: buildSweptCurve([[0.06, 0.16, -0.21], [0.22, 0.26, -0.32], [0.42, 0.16, -0.36], [0.56, -0.08, -0.34]], sectionDiamond(0.016, 0.058), { steps: 14, scaleFn: (t) => [1 - 0.45 * t, 0.8 + 0.4 * Math.sin(t * Math.PI) - 0.5 * t] }) },
    { mat: 'Mat_Primary', mesh: mirrorX(buildSweptCurve([[0.06, 0.16, -0.21], [0.22, 0.26, -0.32], [0.42, 0.16, -0.36], [0.56, -0.08, -0.34]], sectionDiamond(0.016, 0.058), { steps: 14, scaleFn: (t) => [1 - 0.45 * t, 0.8 + 0.4 * Math.sin(t * Math.PI) - 0.5 * t] })) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve([[0, 0.16, -0.22], [0, -0.08, -0.28], [0, -0.42, -0.26]], sectionDiamond(0.028, 0.018), { steps: 12, scaleFn: (t) => [1 - 0.65 * t, 1] }) }
  ]);
}

function buildUmbraEclipseArmor(b) {
  // Jagged obsidian razor-layered pauldrons, abyssal rib carapace, clawed gauntlets, twin dark-wing thrusters
  const spike = [
    { mat: 'Mat_Secondary', mesh: buildArmorShell(0.115, 0.028, -1.2, 2.4, 0.15, 1.5, 12, 8).transform([0.04, 0.03, 0], [0, 0, -0.5]) },
    ...[0, 1, 2].map((i) => ({
      mat: i === 1 ? 'Mat_Metallic' : 'Mat_Tertiary',
      mesh: buildSweptCurve(
        [[0.03, 0.06 - i * 0.04, 0.05 - i * 0.05], [0.16, 0.18 - i * 0.05, -0.04 - i * 0.06], [0.28 - i * 0.03, 0.30 - i * 0.08, -0.14 - i * 0.06]],
        sectionDiamond(0.016, 0.042), { steps: 10, scaleFn: (t) => [1 - 0.8 * t, 1 - 0.8 * t] }
      )
    })),
    { mat: 'Mat_Energy', mesh: buildCrystal(0.018, 0.09, 4).transform([0.14, 0.12, 0.02], [0, 0, -0.65]) }
  ];
  b.addNode('PauldronR', spike);
  b.addNode('PauldronL', spike.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  b.addNode('ChestArmor', [
    ...[-0.04, 0.02, 0.08].map((y, i) => ({
      mat: i === 1 ? 'Mat_Metallic' : 'Mat_Secondary',
      mesh: buildSweptCurve(
        [[0, y - 0.03, 0.215], [0.10, y + 0.01, 0.195], [0.18, y + 0.05, 0.12]],
        sectionDiamond(0.018, 0.024), { steps: 10, scaleFn: (t) => [1 - 0.3 * t, 1 - 0.3 * t] }
      )
    })),
    ...[-0.04, 0.02, 0.08].map((y, i) => ({
      mat: i === 1 ? 'Mat_Metallic' : 'Mat_Secondary',
      mesh: mirrorX(buildSweptCurve(
        [[0, y - 0.03, 0.215], [0.10, y + 0.01, 0.195], [0.18, y + 0.05, 0.12]],
        sectionDiamond(0.018, 0.024), { steps: 10, scaleFn: (t) => [1 - 0.3 * t, 1 - 0.3 * t] }
      ))
    })),
    { mat: 'Mat_Energy', mesh: buildChamferBox(0.026, 0.20, 0.026, 0.005).transform([0, 0.04, 0.21]) }
  ]);

  const gauntlet = [
    { mat: 'Mat_Secondary', mesh: buildChamferBox(0.045, 0.20, 0.078, 0.012).transform([0.042, -0.13, 0]) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve([[0.055, -0.05, 0.02], [0.095, -0.18, -0.06], [0.075, -0.32, -0.12]], sectionDiamond(0.01, 0.028), { steps: 8, scaleFn: (t) => [1 - 0.75 * t, 1 - 0.7 * t] }) }
  ];
  b.addNode('GauntletR', gauntlet);
  b.addNode('GauntletL', gauntlet.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  const greave = [
    { mat: 'Mat_Secondary', mesh: buildChamferBox(0.09, 0.30, 0.10, 0.015).transform([0, -0.16, 0.04]) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve([[0, -0.02, 0.10], [0, -0.14, 0.12], [0, -0.30, 0.09]], sectionDiamond(0.018, 0.036), { steps: 10, scaleFn: (t) => [1 - 0.5 * t, 1 - 0.4 * t] }) },
    { mat: 'Mat_Energy', mesh: buildChamferBox(0.016, 0.18, 0.02, 0.003).transform([0, -0.15, 0.105]) }
  ];
  b.addNode('GreaveR', greave);
  b.addNode('GreaveL', greave.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  // Twin jagged dark-wing thrusters
  const darkWing = (i) => buildSweptCurve(
    [[0.08, 0.14 - i * 0.07, -0.19], [0.24, 0.24 - i * 0.10, -0.30], [0.48 - i * 0.05, 0.18 - i * 0.18, -0.38], [0.64 - i * 0.08, -0.04 - i * 0.22, -0.34]],
    sectionDiamond(0.014, 0.055), { steps: 12, scaleFn: (t) => [1 - 0.5 * t, 0.8 + 0.5 * Math.sin(t * Math.PI) - 0.6 * t] }
  );
  b.addNode('Syandana', [
    { mat: 'Mat_Secondary', mesh: darkWing(0) },
    { mat: 'Mat_Tertiary', mesh: darkWing(1) },
    { mat: 'Mat_Metallic', mesh: darkWing(2) },
    { mat: 'Mat_Secondary', mesh: mirrorX(darkWing(0)) },
    { mat: 'Mat_Tertiary', mesh: mirrorX(darkWing(1)) },
    { mat: 'Mat_Metallic', mesh: mirrorX(darkWing(2)) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.03, 0.16, 6).transform([0, 0.08, -0.24]) }
  ]);
}

function buildAstralArchonArmor(b) {
  // Floating crystalline rune-shard pauldrons, hex matrix chest, runic bracers, tri-crystal celestial Syandana
  const shardPauldron = [
    { mat: 'Mat_Metallic', mesh: buildRing(0.105, 0.009, Math.PI * 1.4, 22, 6).transform([0.09, 0.06, 0], [0.3, 0, -0.6]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.034, 0.17, 6).transform([0.14, 0.15, 0.01], [0.15, 0.2, -0.45]) },
    { mat: 'Mat_Primary', mesh: buildCrystal(0.026, 0.14, 6).transform([0.18, 0.09, -0.06], [-0.25, 0, -0.78]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.022, 0.11, 6).transform([0.15, 0.06, 0.07], [0.35, 0, -0.58]) }
  ];
  b.addNode('PauldronR', shardPauldron);
  b.addNode('PauldronL', shardPauldron.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  b.addNode('ChestArmor', [
    { mat: 'Mat_Metallic', mesh: buildRing(0.092, 0.011, Math.PI * 2, 6, 8).transform([0, 0.075, 0.195]) },
    { mat: 'Mat_Primary', mesh: buildRing(0.068, 0.009, Math.PI * 2, 6, 8).transform([0, 0.075, 0.205], [0, 0, Math.PI / 6]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.034, 0.11, 6).transform([0, 0.075, 0.215]) }
  ]);

  const gauntlet = [
    { mat: 'Mat_Metallic', mesh: buildRing(0.075, 0.009, Math.PI * 2, 6, 6).transform([0, -0.10, 0], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.02, 0.12, 6).transform([0.075, -0.14, -0.02], [0.2, 0, -0.15]) }
  ];
  b.addNode('GauntletR', gauntlet);
  b.addNode('GauntletL', gauntlet.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  const greave = [
    { mat: 'Mat_Primary', mesh: buildArmorShell(0.08, 0.02, -0.8, 1.6, 0.6, 1.7, 10, 8).transform([0, -0.16, 0.02], [0, 0, 0], [1, 1.35, 1]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.02, 0.14, 6).transform([0, -0.12, 0.095], [0.1, 0, 0]) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.086, 0.008, Math.PI * 2, 6, 6).transform([0, -0.06, 0], [Math.PI / 2, 0, 0]) }
  ];
  b.addNode('GreaveR', greave);
  b.addNode('GreaveL', greave.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  b.addNode('Syandana', [
    { mat: 'Mat_Metallic', mesh: buildRing(0.24, 0.012, Math.PI * 2, 6, 8).transform([0, 0.16, -0.27]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.042, 0.28, 6).transform([0, 0.30, -0.28]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.034, 0.22, 6).transform([0.22, 0.08, -0.28], [0, 0, -0.78]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.034, 0.22, 6).transform([-0.22, 0.08, -0.28], [0, 0, 0.78]) },
    { mat: 'Mat_Primary', mesh: buildCrystal(0.03, 0.34, 6).transform([0, -0.18, -0.29], [0, 0, Math.PI]) }
  ]);
}

function buildVanguardDreadnoughtArmor(b) {
  // Heavy gothic paladin pauldrons with tilt shields, furnace gorget, siege gauntlets, dual jet-mantle
  const pauldron = [
    { mat: 'Mat_Primary', mesh: buildArmorShell(0.145, 0.044, -1.35, 2.7, 0.18, 1.55, 16, 10).transform([0.045, 0.04, 0], [0, 0, -0.42]) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.138, 0.018, Math.PI * 1.15, 22, 8).transform([0.055, 0.04, 0], [0, Math.PI / 2, -0.35]) },
    // Front tilt-shield
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.095, 0.14, 0.024, 0.01).transform([0.04, 0.06, 0.135], [-0.15, -0.25, 0]) },
    { mat: 'Mat_Energy', mesh: buildChamferBox(0.032, 0.075, 0.028, 0.005).transform([0.04, 0.06, 0.142], [-0.15, -0.25, 0]) }
  ];
  b.addNode('PauldronR', pauldron);
  b.addNode('PauldronL', pauldron.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  b.addNode('ChestArmor', [
    { mat: 'Mat_Primary', mesh: buildChamferBox(0.32, 0.24, 0.14, 0.028).transform([0, 0.07, 0.145]) },
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.36, 0.065, 0.16, 0.016).transform([0, 0.175, 0.125]) },
    { mat: 'Mat_Energy', mesh: buildChamferBox(0.14, 0.055, 0.04, 0.008).transform([0, 0.07, 0.215]) },
    // Heavy gorget neck shield
    { mat: 'Mat_Secondary', mesh: buildArmorShell(0.16, 0.028, -1.0, 2.0, 0.85, 0.45, 12, 6).transform([0, 0.16, 0.04]) }
  ]);

  const gauntlet = [
    { mat: 'Mat_Primary', mesh: buildChamferBox(0.115, 0.24, 0.115, 0.022).transform([0, -0.13, 0]) },
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.128, 0.055, 0.128, 0.014).transform([0, -0.22, 0]) },
    { mat: 'Mat_Energy', mesh: buildChamferBox(0.025, 0.12, 0.03, 0.004).transform([0.056, -0.12, 0]) }
  ];
  b.addNode('GauntletR', gauntlet);
  b.addNode('GauntletL', gauntlet.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  const greave = [
    { mat: 'Mat_Primary', mesh: buildChamferBox(0.145, 0.34, 0.15, 0.024).transform([0, -0.16, 0.02]) },
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.16, 0.075, 0.17, 0.018).transform([0, -0.02, 0.035]) },
    { mat: 'Mat_Energy', mesh: buildChamferBox(0.032, 0.18, 0.03, 0.005).transform([0, -0.18, 0.095]) }
  ];
  b.addNode('GreaveR', greave);
  b.addNode('GreaveL', greave.map((p) => ({ mat: p.mat, mesh: mirrorX(p.mesh) })));

  // Dual armored jet-mantle reactor pack
  const jet = (s) => [
    { mat: 'Mat_Primary', mesh: buildChamferBox(0.15, 0.34, 0.15, 0.024).transform([s * 0.13, 0.08, -0.22]) },
    { mat: 'Mat_Metallic', mesh: buildLathe([[0.048, 0], [0.068, -0.08], [0.055, -0.14]], 14).transform([s * 0.13, -0.06, -0.24], [0.22, 0, 0]) },
    { mat: 'Mat_Energy', mesh: buildLathe([[0.04, 0], [0.04, -0.05]], 12).transform([s * 0.13, -0.16, -0.26], [0.22, 0, 0]) }
  ];
  b.addNode('Syandana', [...jet(1), ...jet(-1), { mat: 'Mat_Metallic', mesh: buildChamferBox(0.32, 0.08, 0.09, 0.015).transform([0, 0.16, -0.20]) }]);
}

// ===========================================================================
// 3. SIX EQUIPPABLE 3D WEAPONS (public/models/weapons/)
// Origin = grip point, +Y = blade/up or +Z = barrel forward
// ===========================================================================

function buildGalatinePrime(b) {
  // 1.55m twin-fullered split-blade Exalted Greatsword
  const blade = buildSweptCurve(
    [[0, 0.16, 0], [0, 0.65, 0], [0, 1.15, 0], [0, 1.48, 0]],
    sectionFulleredBlade(0.088, 0.018),
    { steps: 18, scaleFn: (t) => [t < 0.8 ? 1 - 0.1 * t : (1 - t) / 0.2 * 0.92, 1 - 0.35 * t], flatNormals: true }
  );
  const plasmaEdge = buildSweptCurve(
    [[0, 0.24, 0], [0, 0.78, 0], [0, 1.24, 0], [0, 1.49, 0]],
    sectionDiamond(0.098, 0.008),
    { steps: 14, scaleFn: (t) => [t < 0.78 ? 1 : (1 - t) / 0.22, 1], flatNormals: true }
  );
  const parts = [
    // Pommel & wrapped hilt
    { mat: 'Mat_Metallic', mesh: buildCrystal(0.036, 0.11, 6).transform([0, -0.24, 0]) },
    { mat: 'Mat_Secondary', mesh: buildLathe([[0.022, -0.19], [0.018, -0.05], [0.024, 0.12]], 14) },
    // Swept golden crossguard wings
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[-0.26, 0.22, 0], [-0.11, 0.14, 0], [0.11, 0.14, 0], [0.26, 0.22, 0]],
      sectionDiamond(0.024, 0.036), { steps: 16, scaleFn: (t) => [0.5 + 0.8 * Math.sin(t * Math.PI), 0.7 + 0.6 * Math.sin(t * Math.PI)] }
    ) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.034, 0.12, 6).transform([0, 0.16, 0]) },
    { mat: 'Mat_Primary', mesh: blade },
    { mat: 'Mat_Energy', mesh: plasmaEdge },
    // Golden spine fuller inlays
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.026, 0.62, 0.038, 0.006).transform([0, 0.56, 0]) }
  ];
  b.addNode('WeaponMesh', parts);
}

function buildScourgeStaff(b) {
  // 1.9m twisted arcane polearm with twin crescent crown blades & suspended void crystal
  const shaft = buildSweptCurve(
    [[0, -0.82, 0], [0, 0, 0], [0, 0.72, 0]],
    sectionHex(0.02, 0.02),
    { steps: 22, scaleFn: (t) => [1 + 0.2 * Math.sin(t * Math.PI * 3), 1 + 0.2 * Math.sin(t * Math.PI * 3)], twistFn: (t) => t * Math.PI * 3 }
  );
  const crescent = buildSweptCurve(
    [[0.05, 0.68, 0], [0.20, 0.84, 0], [0.19, 1.06, 0], [0.05, 1.19, 0]],
    sectionDiamond(0.024, 0.016), { steps: 16, scaleFn: (t) => [0.6 + 0.8 * Math.sin(t * Math.PI), 1] }
  );
  const parts = [
    { mat: 'Mat_Secondary', mesh: shaft },
    { mat: 'Mat_Metallic', mesh: buildLathe([[0.004, -0.98], [0.036, -0.82], [0.024, -0.74]], 12) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.075, 0.012, Math.PI * 2, 20, 6).transform([0, 0.68, 0], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Metallic', mesh: crescent },
    { mat: 'Mat_Metallic', mesh: mirrorX(crescent) },
    { mat: 'Mat_Energy', mesh: buildRing(0.14, 0.008, Math.PI * 2, 28, 6).transform([0, 0.94, 0], [0.25, 0.25, 0]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.056, 0.24, 6).transform([0, 0.94, 0]) }
  ];
  b.addNode('WeaponMesh', parts);
}

function buildFangUmbra(b) {
  // Dual curved assassin plasma daggers (named BladeR and BladeL)
  const makeDagger = () => [
    { mat: 'Mat_Secondary', mesh: buildLathe([[0.018, -0.14], [0.015, 0], [0.022, 0.08]], 12) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[-0.08, 0.11, 0], [0, 0.07, 0], [0.08, 0.11, 0]],
      sectionDiamond(0.014, 0.022), { steps: 10, scaleFn: () => [1, 1] }
    ) },
    { mat: 'Mat_Primary', mesh: buildSweptCurve(
      [[0, 0.09, 0], [0.02, 0.28, 0.02], [0.01, 0.44, 0.05], [-0.04, 0.56, 0.04]],
      sectionFulleredBlade(0.036, 0.01),
      { steps: 14, scaleFn: (t) => [t < 0.7 ? 1 : (1 - t) / 0.3, 1 - 0.3 * t], flatNormals: true }
    ) },
    { mat: 'Mat_Energy', mesh: buildSweptCurve(
      [[0.005, 0.12, 0.005], [0.028, 0.30, 0.025], [0.018, 0.46, 0.052], [-0.032, 0.56, 0.04]],
      sectionDiamond(0.042, 0.004),
      { steps: 12, scaleFn: (t) => [t < 0.72 ? 1 : (1 - t) / 0.28, 1], flatNormals: true }
    ) }
  ];
  b.addNode('BladeR', makeDagger());
  b.addNode('BladeL', makeDagger());
}

function buildSomaPrime(b) {
  // Sleek bullpup pulse assault rifle with signature curved crescent top magazine (+Z forward)
  const parts = [
    // Main sculpted receiver body
    { mat: 'Mat_Primary', mesh: buildChamferBox(0.068, 0.125, 0.62, 0.018).transform([0, 0.05, 0.14]) },
    // Bullpup contoured stock
    { mat: 'Mat_Secondary', mesh: buildChamferBox(0.058, 0.115, 0.26, 0.016).transform([0, 0.025, -0.24], [0.06, 0, 0]) },
    // Grip
    { mat: 'Mat_Secondary', mesh: buildChamferBox(0.04, 0.13, 0.06, 0.01).transform([0, -0.055, -0.02], [-0.26, 0, 0]) },
    // Signature Soma curved crescent top magazine
    { mat: 'Mat_Metallic', mesh: buildSweptCurve(
      [[0, 0.12, -0.04], [0, 0.23, 0.06], [0, 0.24, 0.22], [0, 0.13, 0.28]],
      sectionChamferRect(0.026, 0.016, 0.005), { steps: 16, scaleFn: (t) => [0.7 + 0.5 * Math.sin(t * Math.PI), 1] }
    ) },
    // Long vented precision barrel + muzzle shroud
    { mat: 'Mat_Secondary', mesh: buildLathe([[0.018, 0], [0.018, 0.44]], 16).transform([0, 0.065, 0.42], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Metallic', mesh: buildChamferBox(0.056, 0.072, 0.34, 0.012).transform([0, 0.065, 0.58]) },
    { mat: 'Mat_Energy', mesh: buildChamferBox(0.062, 0.016, 0.36, 0.003).transform([0, 0.065, 0.52]) },
    // Holo-optic rail sight
    { mat: 'Mat_Metallic', mesh: buildRing(0.03, 0.006, Math.PI * 2, 16, 6).transform([0, 0.165, 0.06]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.01, 0.022, 6).transform([0, 0.165, 0.06]) }
  ];
  b.addNode('WeaponMesh', parts);
}

function buildNatarukBow(b) {
  // Sweeping bio-metallic sentient void longbow (held vertically in LeftHand, +Z forward)
  const upperLimb = buildSweptCurve(
    [[0, 0.08, 0.02], [0, 0.38, 0.12], [0, 0.72, -0.06], [0, 0.96, -0.24]],
    sectionDiamond(0.028, 0.044),
    { steps: 18, scaleFn: (t) => [1 - 0.55 * t, 1.1 - 0.7 * t], flatNormals: true }
  );
  const lowerLimb = upperLimb.clone().transform([0, 0, 0], [0, 0, 0], [1, -1, 1]);
  const accentLimb = buildSweptCurve(
    [[0, 0.14, 0.08], [0, 0.44, 0.18], [0, 0.78, -0.02]],
    sectionDiamond(0.016, 0.024),
    { steps: 14, scaleFn: (t) => [1 - 0.65 * t, 1 - 0.65 * t] }
  );
  const parts = [
    { mat: 'Mat_Secondary', mesh: buildChamferBox(0.042, 0.24, 0.068, 0.012) },
    { mat: 'Mat_Primary', mesh: upperLimb },
    { mat: 'Mat_Primary', mesh: lowerLimb },
    { mat: 'Mat_Metallic', mesh: accentLimb },
    { mat: 'Mat_Metallic', mesh: accentLimb.clone().transform([0, 0, 0], [0, 0, 0], [1, -1, 1]) },
    { mat: 'Mat_Energy', mesh: buildRing(0.072, 0.01, Math.PI * 1.35, 22, 6).transform([0, 0, 0.06], [0, Math.PI / 2, 0]) },
    // Glowing laser bowstring
    { mat: 'Mat_Energy', mesh: buildSweptCurve([[0, 0.94, -0.23], [0, -0.94, -0.23]], sectionCircle(8, 0.005, 0.005), { steps: 2, polyline: true }) }
  ];
  b.addNode('WeaponMesh', parts);

  // Separate PlasmaArrow node so CombatSystem can slide it during charge
  b.addNode('PlasmaArrow', [
    { mat: 'Mat_Energy', mesh: buildSweptCurve([[0, 0, -0.22], [0, 0, 0.56]], sectionCircle(8, 0.007, 0.007), { steps: 4, polyline: true }) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.024, 0.14, 4).transform([0, 0, 0.60], [Math.PI / 2, 0, 0]) }
  ]);
}

function buildArcaCatalyst(b) {
  // Ornate techno-arcane hand cannon with concentric runic barrel rings (+Z forward)
  const parts = [
    { mat: 'Mat_Secondary', mesh: buildChamferBox(0.056, 0.14, 0.08, 0.012).transform([0, -0.055, -0.04], [-0.24, 0, 0]) },
    { mat: 'Mat_Primary', mesh: buildChamferBox(0.084, 0.10, 0.34, 0.02).transform([0, 0.05, 0.10]) },
    // Concentric floating arcane barrel rings
    { mat: 'Mat_Metallic', mesh: buildRing(0.054, 0.012, Math.PI * 2, 6, 8).transform([0, 0.055, 0.28]) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.048, 0.01, Math.PI * 2, 6, 8).transform([0, 0.055, 0.39], [0, 0, Math.PI / 6]) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.042, 0.009, Math.PI * 2, 6, 8).transform([0, 0.055, 0.49]) },
    // Glowing plasma chamber core
    { mat: 'Mat_Energy', mesh: buildLathe([[0.026, 0], [0.032, 0.14], [0.02, 0.36]], 14).transform([0, 0.055, 0.14], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Metallic', mesh: buildSweptCurve([[-0.055, 0.09, 0.05], [-0.068, 0.06, 0.30], [-0.048, 0.055, 0.50]], sectionDiamond(0.014, 0.014), { steps: 10, scaleFn: (t) => [1 - 0.35 * t, 1 - 0.35 * t] }) },
    { mat: 'Mat_Metallic', mesh: mirrorX(buildSweptCurve([[-0.055, 0.09, 0.05], [-0.068, 0.06, 0.30], [-0.048, 0.055, 0.50]], sectionDiamond(0.014, 0.014), { steps: 10, scaleFn: (t) => [1 - 0.35 * t, 1 - 0.35 * t] })) }
  ];
  b.addNode('WeaponMesh', parts);
}

// ===========================================================================
// 4. TRAINING GROUNDS PROPS & SENTINEL DRONE (public/models/arena/)
// ===========================================================================

function buildSimulacrumPillar(b) {
  // 8m fluted obsidian & Orokin-gold monolith pillar with vertical void conduits
  const shaftProfile = [
    [1.15, 0], [1.05, 0.35], [0.78, 0.65], [0.68, 4.2], [0.76, 6.8], [0.95, 7.6], [1.18, 7.9], [0.85, 8.2]
  ];
  const parts = [
    { mat: 'Mat_Secondary', mesh: buildLathe(shaftProfile, 8) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.86, 0.06, Math.PI * 2, 24, 8).transform([0, 0.72, 0], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.80, 0.05, Math.PI * 2, 24, 8).transform([0, 4.1, 0], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Metallic', mesh: buildRing(1.08, 0.075, Math.PI * 2, 24, 8).transform([0, 7.85, 0], [Math.PI / 2, 0, 0]) },
    // Glowing vertical void conduits on 4 faces
    ...[0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      return {
        mat: 'Mat_Energy',
        mesh: buildChamferBox(0.08, 6.8, 0.08, 0.015).transform([Math.cos(a) * 0.72, 4.15, Math.sin(a) * 0.72], [0, -a, 0])
      };
    }),
    // Crown floating void crystal
    { mat: 'Mat_Energy', mesh: buildCrystal(0.32, 1.35, 6).transform([0, 9.2, 0]) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.68, 0.04, Math.PI * 2, 24, 8).transform([0, 9.2, 0], [Math.PI * 0.3, 0, 0]) }
  ];
  b.addNode('Pillar', parts);
}

function buildArsenalPad(b) {
  // Concentric Warframe Arsenal dais
  const parts = [
    { mat: 'Mat_Secondary', mesh: buildLathe([[3.6, 0], [3.5, 0.14], [3.05, 0.24], [2.4, 0.26], [2.2, 0.22], [0.01, 0.22]], 36) },
    { mat: 'Mat_Metallic', mesh: buildRing(3.15, 0.045, Math.PI * 2, 48, 8).transform([0, 0.22, 0], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Metallic', mesh: buildRing(2.28, 0.04, Math.PI * 2, 48, 8).transform([0, 0.25, 0], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Energy', mesh: buildRing(2.68, 0.025, Math.PI * 2, 48, 8).transform([0, 0.255, 0], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Energy', mesh: buildRing(1.55, 0.018, Math.PI * 2, 40, 6).transform([0, 0.24, 0], [Math.PI / 2, 0, 0]) },
    // Back ceremonial golden arch halo
    { mat: 'Mat_Metallic', mesh: buildRing(2.6, 0.075, Math.PI * 1.12, 36, 10, [0.7, 1.4], true).transform([0, 1.85, -2.1], [0, 0, -Math.PI * 0.06]) },
    { mat: 'Mat_Energy', mesh: buildRing(2.38, 0.024, Math.PI * 1.0, 32, 8).transform([0, 1.85, -2.1], [0, 0, 0]) }
  ];
  b.addNode('ArsenalPad', parts);
}

function buildSentinelDrone(b) {
  // Articulated hovering Orokin/Corpus combat drone
  const wing = buildSweptCurve(
    [[0.22, 0.05, 0], [0.58, 0.14, -0.06], [0.95, 0.02, -0.22]],
    sectionDiamond(0.032, 0.095), { steps: 12, scaleFn: (t) => [1 - 0.5 * t, 1 - 0.55 * t] }
  );
  const parts = [
    { mat: 'Mat_Primary', mesh: buildSculptedHelm(0.32, 0.26, 0.42) },
    { mat: 'Mat_Metallic', mesh: buildRing(0.42, 0.035, Math.PI * 1.5, 28, 8).transform([0, 0, 0], [Math.PI / 2, 0, -Math.PI * 0.25]) },
    // Glowing optic core
    { mat: 'Mat_Energy', mesh: buildCrystal(0.14, 0.24, 8).transform([0, 0, 0.36], [Math.PI / 2, 0, 0]) },
    // Swept hover wings
    { mat: 'Mat_Secondary', mesh: wing },
    { mat: 'Mat_Secondary', mesh: mirrorX(wing) },
    // Twin under-slung plasma barrels
    { mat: 'Mat_Metallic', mesh: buildLathe([[0.045, 0], [0.035, 0.55]], 12).transform([0.28, -0.18, 0.02], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Metallic', mesh: buildLathe([[0.045, 0], [0.035, 0.55]], 12).transform([-0.28, -0.18, 0.02], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.04, 0.14, 6).transform([0.28, -0.18, 0.58], [Math.PI / 2, 0, 0]) },
    { mat: 'Mat_Energy', mesh: buildCrystal(0.04, 0.14, 6).transform([-0.28, -0.18, 0.58], [Math.PI / 2, 0, 0]) }
  ];
  b.addNode('Drone', parts);
}

// ---------------------------------------------------------------------------
// Execute All 16 Exports
// ---------------------------------------------------------------------------
function main() {
  console.log('Generating shared procedural 256x256 PNG PBR textures...');
  const textures = generateProceduralTextures();

  saveGLB('classes/knight_kit.glb', textures, buildKnightKit);
  saveGLB('classes/sorcerer_kit.glb', textures, buildSorcererKit);
  saveGLB('classes/rogue_kit.glb', textures, buildRogueKit);

  saveGLB('armor/armor_orokin_prime.glb', textures, buildOrokinPrimeArmor);
  saveGLB('armor/armor_umbra_eclipse.glb', textures, buildUmbraEclipseArmor);
  saveGLB('armor/armor_astral_archon.glb', textures, buildAstralArchonArmor);
  saveGLB('armor/armor_vanguard_dreadnought.glb', textures, buildVanguardDreadnoughtArmor);

  saveGLB('weapons/weapon_galatine_prime.glb', textures, buildGalatinePrime);
  saveGLB('weapons/weapon_scourge_staff.glb', textures, buildScourgeStaff);
  saveGLB('weapons/weapon_fang_umbra.glb', textures, buildFangUmbra);
  saveGLB('weapons/weapon_soma_prime.glb', textures, buildSomaPrime);
  saveGLB('weapons/weapon_nataruk_bow.glb', textures, buildNatarukBow);
  saveGLB('weapons/weapon_arca_catalyst.glb', textures, buildArcaCatalyst);

  saveGLB('arena/simulacrum_pillar.glb', textures, buildSimulacrumPillar);
  saveGLB('arena/arsenal_pad.glb', textures, buildArsenalPad);
  saveGLB('arena/sentinel_drone.glb', textures, buildSentinelDrone);

  console.log('All 16 sculpted PBR GLB models generated successfully.');
}

main();

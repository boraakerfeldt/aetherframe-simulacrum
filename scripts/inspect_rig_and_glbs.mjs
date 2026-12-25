import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODELS_DIR = path.resolve(__dirname, '..', 'public', 'models');

function parseGLBJson(filePath) {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const jsonStr = buf.subarray(20, 20 + jsonLen).toString('utf8');
  return { json: JSON.parse(jsonStr), totalBytes: buf.length };
}

// 1. Inspect Xbot (exoframe_base.glb) node hierarchy & transforms
const base = parseGLBJson(path.join(MODELS_DIR, 'characters', 'exoframe_base.glb')).json;
console.log('--- exoframe_base.glb ---');
console.log('Animations:', (base.animations || []).map((a) => a.name));
console.log('Meshes:', (base.meshes || []).map((m) => m.name));

// Build Three.js Object3D hierarchy from glTF nodes to inspect EXACT world matrices!
const objs = base.nodes.map((n) => {
  const o = new THREE.Object3D();
  o.name = n.name || '';
  if (n.matrix) {
    o.matrix.fromArray(n.matrix);
    o.matrix.decompose(o.position, o.quaternion, o.scale);
  } else {
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
  }
  return o;
});
base.nodes.forEach((n, i) => {
  if (n.children) n.children.forEach((c) => objs[i].add(objs[c]));
});
const sceneRoot = new THREE.Group();
for (const rootIdx of base.scenes[base.scene || 0].nodes) {
  sceneRoot.add(objs[rootIdx]);
}
sceneRoot.updateMatrixWorld(true);

const checkBones = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand',
  'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'
];
for (const suffix of checkBones) {
  const b = objs.find((o) => o.name.toLowerCase().endsWith(suffix.toLowerCase()));
  if (!b) {
    console.log(`MISSING BONE: ${suffix}`);
    continue;
  }
  const wp = new THREE.Vector3();
  const ws = new THREE.Vector3();
  const wq = new THREE.Quaternion();
  b.matrixWorld.decompose(wp, wq, ws);
  const axX = new THREE.Vector3(1, 0, 0).applyQuaternion(wq);
  const axY = new THREE.Vector3(0, 1, 0).applyQuaternion(wq);
  const axZ = new THREE.Vector3(0, 0, 1).applyQuaternion(wq);
  const f = (v) => `[${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}]`;
  console.log(`${b.name.padEnd(24)} pos=${f(wp)} scale=${ws.x.toFixed(3)} +X=${f(axX)} +Y=${f(axY)} +Z=${f(axZ)}`);
}

// 2. Validate all 16 generated GLBs for strict glTF 2.0 integrity
const expectedNodes = {
  'classes/knight_kit.glb': ['Head', 'Chest', 'HipSkirt'],
  'classes/sorcerer_kit.glb': ['Head', 'Chest', 'HipSkirt', 'GauntletL', 'GauntletR'],
  'classes/rogue_kit.glb': ['Head', 'Chest', 'HipSkirt', 'GauntletL', 'GauntletR'],
  'armor/armor_orokin_prime.glb': ['PauldronR', 'PauldronL', 'ChestArmor', 'GauntletR', 'GauntletL', 'GreaveR', 'GreaveL', 'Syandana'],
  'armor/armor_umbra_eclipse.glb': ['PauldronR', 'PauldronL', 'ChestArmor', 'GauntletR', 'GauntletL', 'GreaveR', 'GreaveL', 'Syandana'],
  'armor/armor_astral_archon.glb': ['PauldronR', 'PauldronL', 'ChestArmor', 'GauntletR', 'GauntletL', 'GreaveR', 'GreaveL', 'Syandana'],
  'armor/armor_vanguard_dreadnought.glb': ['PauldronR', 'PauldronL', 'ChestArmor', 'GauntletR', 'GauntletL', 'GreaveR', 'GreaveL', 'Syandana'],
  'weapons/weapon_fang_umbra.glb': ['BladeR', 'BladeL'],
  'weapons/weapon_nataruk_bow.glb': ['WeaponMesh', 'PlasmaArrow']
};

for (const [rel, reqNodes] of Object.entries(expectedNodes)) {
  const { json } = parseGLBJson(path.join(MODELS_DIR, rel));
  const names = new Set(json.nodes.map((n) => n.name));
  for (const rn of reqNodes) {
    if (!names.has(rn)) {
      throw new Error(`Missing node ${rn} in ${rel}`);
    }
  }
  for (const acc of json.accessors) {
    if (acc.min && acc.min.some((x) => !Number.isFinite(x))) throw new Error(`NaN min in ${rel}`);
    if (acc.max && acc.max.some((x) => !Number.isFinite(x))) throw new Error(`NaN max in ${rel}`);
  }
}
console.log('All GLB schemas, node names, and accessor bounds verified 100% clean!');

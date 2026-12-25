import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { ARENA_ASSETS, CLASSES, ARMOR_SETS, WEAPONS } from '../data/catalog.js';

export class AssetManager {
  constructor() {
    this.loader = new GLTFLoader();
    this.cache = new Map();
    this.sharedNormalMap = null;
    this.sharedMRMap = null;
    this.sharedEmissiveMap = null;
  }

  async preloadAll(onProgress) {
    const urls = new Set([
      ARENA_ASSETS.baseRig,
      ARENA_ASSETS.pillar,
      ARENA_ASSETS.arsenalPad,
      ARENA_ASSETS.drone,
      ...Object.values(CLASSES).map((c) => c.kitUrl),
      ...Object.values(ARMOR_SETS).filter((a) => a.url).map((a) => a.url),
      ...Object.values(WEAPONS.ranged).map((w) => w.url),
      ...Object.values(WEAPONS.melee).map((w) => w.url)
    ]);

    const list = Array.from(urls);
    let done = 0;

    await Promise.all(list.map(async (url) => {
      const gltf = await this.loader.loadAsync(url);
      this.cache.set(url, gltf);
      // Capture shared procedural PBR textures embedded in our generated GLBs
      if (!this.sharedNormalMap && url.includes('knight_kit')) {
        gltf.scene.traverse((obj) => {
          if (obj.isMesh && obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (m.name === 'Mat_Primary' && m.normalMap) this.sharedNormalMap = m.normalMap;
              if (m.name === 'Mat_Primary' && m.roughnessMap) this.sharedMRMap = m.roughnessMap;
              if (m.name === 'Mat_Energy' && m.emissiveMap) this.sharedEmissiveMap = m.emissiveMap;
            }
          }
        });
      }
      done++;
      if (onProgress) onProgress(done / list.length, url.split('/').pop());
    }));
  }

  getGLTF(url) {
    return this.cache.get(url);
  }

  /**
   * Instantiates a static or multi-node GLB with cloned materials so tinting doesn't leak globally
   */
  instantiate(url) {
    const gltf = this.cache.get(url);
    if (!gltf) throw new Error(`Asset not loaded: ${url}`);
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if (obj.isMesh) {
        obj.material = this._upgradeMaterial(obj.material);
      }
    });
    return clone;
  }

  /**
   * Clones the named sub-node from a class kit or armor set GLB
   */
  instantiateNode(url, nodeName) {
    const gltf = this.cache.get(url);
    if (!gltf) return null;
    const found = gltf.scene.getObjectByName(nodeName);
    if (!found) return null;
    const clone = found.clone(true);
    clone.traverse((obj) => {
      if (obj.isMesh) {
        obj.material = this._upgradeMaterial(obj.material);
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return clone;
  }

  /**
   * Safely clones the rigged Xbot humanoid skeleton
   */
  cloneRiggedCharacter() {
    const gltf = this.cache.get(ARENA_ASSETS.baseRig);
    if (!gltf) throw new Error('Base rigged character not loaded');
    const root = SkeletonUtils.clone(gltf.scene);
    return { root, animations: gltf.animations || [] };
  }

  /**
   * Upgrades glTF standard materials into crisp Warframe clearcoated PBR materials
   */
  _upgradeMaterial(srcMat) {
    const name = srcMat?.name || '';
    if (name === 'Mat_Energy') {
      const m = new THREE.MeshStandardMaterial({
        name: 'Mat_Energy',
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color('#2ce8ff'),
        emissive: srcMat.emissive ? srcMat.emissive.clone() : new THREE.Color('#2ce8ff'),
        emissiveIntensity: 2.35,
        metalness: 0.1,
        roughness: 0.12,
        toneMapped: false,
        side: THREE.DoubleSide
      });
      return m;
    }
    if (name === 'Mat_Metallic') {
      return new THREE.MeshPhysicalMaterial({
        name: 'Mat_Metallic',
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color('#e8bd5e'),
        metalness: 0.96,
        roughness: 0.15,
        clearcoat: 0.45,
        clearcoatRoughness: 0.12,
        side: THREE.DoubleSide
      });
    }
    if (name === 'Mat_Primary' || name === 'Mat_Secondary' || name === 'Mat_Tertiary') {
      return new THREE.MeshPhysicalMaterial({
        name,
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color('#dfe4ed'),
        normalMap: srcMat.normalMap || null,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughnessMap: srcMat.roughnessMap || null,
        metalnessMap: srcMat.metalnessMap || null,
        metalness: name === 'Mat_Tertiary' ? 0.56 : 0.34,
        roughness: name === 'Mat_Secondary' ? 0.42 : 0.26,
        clearcoat: name === 'Mat_Primary' ? 0.72 : 0.35,
        clearcoatRoughness: 0.16,
        side: THREE.DoubleSide
      });
    }
    return srcMat.clone();
  }

  /**
   * Apply Warframe FashionFrame 5-channel tinting recursively to any object
   */
  applyPalette(obj, palette, emissiveBoost = 2.35) {
    if (!obj || !palette) return;
    obj.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        switch (m.name) {
          case 'Mat_Primary':
            m.color.set(palette.primary);
            break;
          case 'Mat_Secondary':
            m.color.set(palette.secondary);
            break;
          case 'Mat_Tertiary':
            m.color.set(palette.tertiary);
            break;
          case 'Mat_Metallic':
            m.color.set(palette.metallic);
            break;
          case 'Mat_Energy':
            m.color.set(palette.energy);
            if (m.emissive) {
              m.emissive.set(palette.energy);
              m.emissiveIntensity = emissiveBoost;
            }
            break;
          default:
            break;
        }
      }
    });
  }
}

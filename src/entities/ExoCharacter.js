import * as THREE from 'three';
import { CLASSES, ARMOR_SETS, WEAPONS, PALETTES } from '../data/catalog.js';

function findBone(root, suffix) {
  let found = null;
  const target = suffix.toLowerCase();
  root.traverse((obj) => {
    if (found) return;
    if (obj.isBone) {
      const n = obj.name.toLowerCase();
      if (n.endsWith(target) || n.endsWith(':' + target)) {
        found = obj;
      }
    }
  });
  return found;
}

/**
 * Dynamic cloth/energy ribbon syandana strip driven by velocity & harmonic waves
 */
class DynamicRibbon {
  constructor(segments, width, length, colorMat) {
    this.segments = segments;
    this.width = width;
    this.length = length;
    this.nodes = [];
    for (let i = 0; i <= segments; i++) {
      this.nodes.push(new THREE.Vector3(0, -i * (length / segments), 0));
    }

    const verts = new Float32Array((segments + 1) * 2 * 3);
    const uvs = new Float32Array((segments + 1) * 2 * 2);
    const indices = [];
    for (let i = 0; i <= segments; i++) {
      const v = i / segments;
      uvs[i * 4] = 0; uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1; uvs[i * 4 + 3] = v;
    }
    for (let i = 0; i < segments; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    this.mesh = new THREE.Mesh(geo, colorMat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.anchorOffset = new THREE.Vector3();
    this.tmpWorld = new THREE.Vector3();
    this.tmpQuat = new THREE.Quaternion();
    this.tmpSide = new THREE.Vector3();
  }

  reset(anchorObj, offset) {
    this.anchorOffset.copy(offset);
    anchorObj.updateWorldMatrix(true, false);
    this.tmpWorld.copy(offset).applyMatrix4(anchorObj.matrixWorld);
    for (let i = 0; i <= this.segments; i++) {
      this.nodes[i].copy(this.tmpWorld).y -= i * (this.length / this.segments);
    }
  }

  update(dt, elapsed, anchorObj, charVelocity, phaseOffset = 0, energyFlow = false) {
    anchorObj.updateWorldMatrix(true, false);
    anchorObj.getWorldQuaternion(this.tmpQuat);
    this.tmpWorld.copy(this.anchorOffset).applyMatrix4(anchorObj.matrixWorld);
    this.nodes[0].copy(this.tmpWorld);

    const segLen = this.length / this.segments;
    this.tmpSide.set(1, 0, 0).applyQuaternion(this.tmpQuat);
    const backDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.tmpQuat);

    for (let i = 1; i <= this.segments; i++) {
      const p = this.nodes[i];
      const prev = this.nodes[i - 1];
      const wave = Math.sin(elapsed * 4.2 + i * 0.65 + phaseOffset) * (0.28 + i * 0.14);
      const dragX = -charVelocity.x * 0.18 + this.tmpSide.x * wave * (energyFlow ? 0.5 : 0.25);
      const dragZ = -charVelocity.z * 0.18 + backDir.z * (0.45 + wave * 0.2);
      const gravY = energyFlow ? -1.4 + Math.cos(elapsed * 3.5 + i + phaseOffset) * 0.6 : -6.2;

      p.x += dragX * dt * 2.2;
      p.y += (gravY - charVelocity.y * 0.08) * dt * 0.7;
      p.z += dragZ * dt * 2.2;

      // Distance constraint
      const diff = p.clone().sub(prev);
      const d = diff.length() || 0.0001;
      p.copy(prev).addScaledVector(diff, segLen / d);
    }

    const posAttr = this.mesh.geometry.attributes.position;
    for (let i = 0; i <= this.segments; i++) {
      const n = this.nodes[i];
      const taper = energyFlow
        ? Math.sin((i / this.segments) * Math.PI * 0.85 + 0.15)
        : (1 - (i / this.segments) * 0.35);
      const halfW = this.width * 0.5 * taper;
      posAttr.setXYZ(i * 2, n.x - this.tmpSide.x * halfW, n.y - this.tmpSide.y * halfW, n.z - this.tmpSide.z * halfW);
      posAttr.setXYZ(i * 2 + 1, n.x + this.tmpSide.x * halfW, n.y + this.tmpSide.y * halfW, n.z + this.tmpSide.z * halfW);
    }
    posAttr.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

export class ExoCharacter {
  constructor(assets, scene) {
    this.assets = assets;
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'ExoCharacterRoot';
    this.scene.add(this.root);

    this.modelGroup = new THREE.Group();
    this.root.add(this.modelGroup);

    const { root, animations } = assets.cloneRiggedCharacter();
    this.rig = root;
    this.modelGroup.add(this.rig);

    this._upgradeBaseSkinMaterials();
    this._findBonesAndBuildAnchors();
    this._setupAnimations(animations);

    // State
    this.classId = 'knight';
    this.armorId = 'orokin_prime';
    this.rangedId = 'soma_prime';
    this.meleeId = 'galatine_prime';
    this.palette = { ...PALETTES.orokin_royal };
    this.slotVisibility = {
      pauldrons: true,
      chest: true,
      limbs: true,
      syandana: true
    };

    // Attached modular containers
    this.classParts = [];
    this.armorParts = [];
    this.rangedObj = null;
    this.meleeObj = null;
    this.meleeObjL = null;
    this.plasmaArrow = null;
    this.activeWeaponMode = 'ranged'; // 'ranged' | 'melee'
    this.bladeTipRef = new THREE.Object3D();
    this.bladeBaseRef = new THREE.Object3D();

    // Dynamic cloth syandanas in world space
    this.ribbons = [];
    this.ribbonGroup = new THREE.Group();
    this.scene.add(this.ribbonGroup);

    // Class special visual overlays (e.g., Exalted Blade, Iron Aegis hex shields, Smoke Cloak)
    this.exaltedAura = null;
    this.aegisGroup = new THREE.Group();
    this.aegisGroup.visible = false;
    this.root.add(this.aegisGroup);
    this._buildAegisShields();

    this.cloakActive = false;
    this.exaltedActive = false;

    // Procedural combat pose state
    this.combatPose = {
      meleeTimer: 0,
      meleeDuration: 0.42,
      meleeStage: 0,
      slamActive: false,
      castTimer: 0,
      castType: 'thrust',
      aimWeight: 0,
      bowCharge: 0,
      slideWeight: 0,
      bulletJumpTimer: 0,
      bulletJumpSpin: 0,
      channelBeam: false,
      aimPitch: 0
    };

    this.applyLoadout({
      classId: 'knight',
      armorId: 'orokin_prime',
      rangedId: 'soma_prime',
      meleeId: 'galatine_prime',
      palette: { ...PALETTES.orokin_royal }
    });
  }

  _upgradeBaseSkinMaterials() {
    this.baseSurfaceMat = new THREE.MeshPhysicalMaterial({
      name: 'Mat_Primary',
      color: '#ebeef5',
      normalMap: this.assets.sharedNormalMap || null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: this.assets.sharedMRMap || null,
      metalness: 0.38,
      roughness: 0.28,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16
    });
    this.baseJointMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Secondary',
      color: '#1b202e',
      normalMap: this.assets.sharedNormalMap || null,
      normalScale: new THREE.Vector2(0.55, 0.55),
      emissive: new THREE.Color('#2ce8ff'),
      emissiveMap: this.assets.sharedEmissiveMap || null,
      emissiveIntensity: 0.95,
      metalness: 0.48,
      roughness: 0.44
    });

    this.rig.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const tag = ((obj.name || '') + ' ' + (obj.material?.name || '')).toLowerCase();
      const vertCount = obj.geometry?.attributes?.position?.count || 0;
      if (tag.includes('surface') || (!tag.includes('joint') && vertCount > 8000)) {
        obj.material = this.baseSurfaceMat;
      } else {
        obj.material = this.baseJointMat;
      }
    });
  }

  _findBonesAndBuildAnchors() {
    const boneNames = [
      'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
      'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm',
      'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand',
      'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'
    ];
    this.bones = {};
    this.anchors = {};

    this.rig.updateMatrixWorld(true);
    const ws = new THREE.Vector3();

    for (const name of boneNames) {
      const bone = findBone(this.rig, name);
      if (!bone) continue;
      this.bones[name] = bone;
      bone.updateWorldMatrix(true, false);
      bone.getWorldScale(ws);
      const anchor = new THREE.Group();
      anchor.name = 'Anchor_' + name;
      // Neutralize Mixamo 0.01 cm Armature scale so all attached GLBs are true 1.0 = 1m!
      anchor.scale.set(1 / (ws.x || 1), 1 / (ws.y || 1), 1 / (ws.z || 1));
      bone.add(anchor);
      this.anchors[name] = anchor;
    }
  }

  _setupAnimations(animations) {
    this.mixer = new THREE.AnimationMixer(this.rig);
    this.actions = {};
    for (const clip of animations) {
      const key = clip.name.toLowerCase();
      const action = this.mixer.clipAction(clip);
      if (key.includes('idle')) this.actions.idle = action;
      else if (key.includes('walk')) this.actions.walk = action;
      else if (key.includes('run')) this.actions.run = action;
    }
    if (!this.actions.idle && animations[0]) this.actions.idle = this.mixer.clipAction(animations[0]);
    if (!this.actions.walk) this.actions.walk = this.actions.idle;
    if (!this.actions.run) this.actions.run = this.actions.walk;

    this.currentActionName = 'idle';
    if (this.actions.idle) this.actions.idle.play();
  }

  _buildAegisShields() {
    const mat = new THREE.MeshPhysicalMaterial({
      name: 'Mat_Energy',
      color: '#ffce54',
      emissive: '#ffbe38',
      emissiveIntensity: 1.8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide
    });
    for (let i = 0; i < 4; i++) {
      const hex = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 6), mat);
      hex.rotation.x = Math.PI / 2;
      const a = (i / 4) * Math.PI * 2;
      hex.position.set(Math.cos(a) * 1.15, 1.15, Math.sin(a) * 1.15);
      hex.lookAt(0, 1.15, 0);
      this.aegisGroup.add(hex);
    }
  }

  _clearList(list) {
    for (const item of list) {
      if (item.parent) item.parent.remove(item);
    }
    list.length = 0;
  }

  applyLoadout({ classId, armorId, rangedId, meleeId, palette, slotVisibility }) {
    if (classId) this.classId = classId;
    if (armorId !== undefined) this.armorId = armorId;
    if (rangedId) this.rangedId = rangedId;
    if (meleeId) this.meleeId = meleeId;
    if (palette) this.palette = { ...palette };
    if (slotVisibility) this.slotVisibility = { ...slotVisibility };

    const cls = CLASSES[this.classId];
    // Unique class physique scale
    this.modelGroup.scale.set(...cls.physique.scale);
    this.modelGroup.position.y = cls.physique.hoverOffset || 0;

    // 1. Rebuild Class Signature Kit
    this._clearList(this.classParts);
    const attachTo = (url, nodeName, anchorName, pos = [0, 0, 0], rot = [0, 0, 0], scl = 1, bucket = this.classParts) => {
      const anchor = this.anchors[anchorName];
      if (!anchor || !url) return null;
      const node = this.assets.instantiateNode(url, nodeName);
      if (!node) return null;
      node.position.set(...pos);
      node.rotation.set(...rot);
      node.scale.setScalar(scl);
      anchor.add(node);
      bucket.push(node);
      return node;
    };

    attachTo(cls.kitUrl, 'Head', 'Head', [0, 0.08, 0.015], [0, 0, 0], 1.04);
    attachTo(cls.kitUrl, 'Chest', 'Spine2', [0, 0.02, 0.0], [0, 0, 0], 1.02);
    attachTo(cls.kitUrl, 'HipSkirt', 'Hips', [0, -0.02, 0], [0, 0, 0], 1.02);
    if (this.classId === 'sorcerer' || this.classId === 'rogue') {
      // In Xbot bind pose, LeftForeArm extends along +X and RightForeArm along -X
      attachTo(cls.kitUrl, 'GauntletR', 'LeftForeArm', [0.02, 0, 0], [0, 0, Math.PI * 0.5], 1.0);
      attachTo(cls.kitUrl, 'GauntletL', 'RightForeArm', [-0.02, 0, 0], [0, 0, -Math.PI * 0.5], 1.0);
    }

    // 2. Rebuild Armor Set Pieces (Note: character faces +Z, so Left side is +X and Right side is -X)
    this._clearList(this.armorParts);
    const armor = ARMOR_SETS[this.armorId];
    if (armor && armor.url) {
      if (this.slotVisibility.pauldrons) {
        attachTo(armor.url, 'PauldronR', 'LeftArm', [0.02, 0.02, 0], [0, 0, -0.08], 1.02, this.armorParts);
        attachTo(armor.url, 'PauldronL', 'RightArm', [-0.02, 0.02, 0], [0, 0, 0.08], 1.02, this.armorParts);
      }
      if (this.slotVisibility.chest) {
        attachTo(armor.url, 'ChestArmor', 'Spine2', [0, 0.03, 0], [0, 0, 0], 1.02, this.armorParts);
      }
      if (this.slotVisibility.limbs) {
        attachTo(armor.url, 'GauntletR', 'LeftForeArm', [0.02, 0, 0], [0, 0, Math.PI * 0.5], 1.0, this.armorParts);
        attachTo(armor.url, 'GauntletL', 'RightForeArm', [-0.02, 0, 0], [0, 0, -Math.PI * 0.5], 1.0, this.armorParts);
        attachTo(armor.url, 'GreaveR', 'LeftLeg', [0, 0.02, 0], [0, 0, 0], 1.02, this.armorParts);
        attachTo(armor.url, 'GreaveL', 'RightLeg', [0, 0.02, 0], [0, 0, 0], 1.02, this.armorParts);
      }
      if (this.slotVisibility.syandana) {
        attachTo(armor.url, 'Syandana', 'Spine2', [0, 0.04, 0.0], [0, 0, 0], 1.02, this.armorParts);
      }
    }

    // 3. Rebuild Dynamic Cloth Syandana / Scarf / Arcane Streamers
    this._rebuildRibbons(cls.physique.syandanaType);

    // 4. Rebuild Weapons
    this._rebuildWeapons();

    // 5. Apply Palette across entire character + weapons + armor + ribbons
    this.applyPalette(this.palette);
  }

  _rebuildRibbons(type) {
    for (const r of this.ribbons) this.ribbonGroup.remove(r.mesh);
    this.ribbons.length = 0;
    if (!this.slotVisibility.syandana || !this.anchors.Spine2) return;

    const clothMat = new THREE.MeshPhysicalMaterial({
      name: type === 'streamers' ? 'Mat_Energy' : 'Mat_Secondary',
      color: type === 'streamers' ? this.palette.energy : this.palette.secondary,
      emissive: type === 'streamers' ? new THREE.Color(this.palette.energy) : new THREE.Color('#000000'),
      emissiveIntensity: type === 'streamers' ? 1.8 : 0,
      transparent: type === 'streamers',
      opacity: type === 'streamers' ? 0.72 : 1.0,
      roughness: 0.45,
      side: THREE.DoubleSide
    });
    const trimMat = new THREE.MeshStandardMaterial({
      name: 'Mat_Metallic',
      color: this.palette.metallic,
      metalness: 0.85,
      roughness: 0.25,
      side: THREE.DoubleSide
    });

    if (type === 'cape') {
      const mainCape = new DynamicRibbon(10, 0.48, 1.25, clothMat);
      mainCape.reset(this.anchors.Spine2, new THREE.Vector3(0, 0.14, -0.18));
      this.ribbons.push(mainCape);
      this.ribbonGroup.add(mainCape.mesh);
    } else if (type === 'streamers') {
      const sL = new DynamicRibbon(10, 0.16, 1.45, clothMat);
      const sR = new DynamicRibbon(10, 0.16, 1.45, clothMat);
      sL.reset(this.anchors.Spine2, new THREE.Vector3(-0.22, 0.16, -0.22));
      sR.reset(this.anchors.Spine2, new THREE.Vector3(0.22, 0.16, -0.22));
      this.ribbons.push(sL, sR);
      this.ribbonGroup.add(sL.mesh, sR.mesh);
    } else {
      const scL = new DynamicRibbon(12, 0.13, 1.55, trimMat);
      const scR = new DynamicRibbon(12, 0.10, 1.25, clothMat);
      scL.reset(this.anchors.Spine2, new THREE.Vector3(-0.08, 0.22, -0.14));
      scR.reset(this.anchors.Spine2, new THREE.Vector3(0.08, 0.22, -0.14));
      this.ribbons.push(scL, scR);
      this.ribbonGroup.add(scL.mesh, scR.mesh);
    }
  }

  _rebuildWeapons() {
    if (this.rangedObj?.parent) this.rangedObj.parent.remove(this.rangedObj);
    if (this.meleeObj?.parent) this.meleeObj.parent.remove(this.meleeObj);
    if (this.meleeObjL?.parent) this.meleeObjL.parent.remove(this.meleeObjL);
    this.rangedObj = null;
    this.meleeObj = null;
    this.meleeObjL = null;
    this.plasmaArrow = null;

    const rDef = WEAPONS.ranged[this.rangedId];
    const mDef = WEAPONS.melee[this.meleeId];

    // Ranged weapon
    this.rangedObj = this.assets.instantiate(rDef.url);
    this.plasmaArrow = this.rangedObj.getObjectByName('PlasmaArrow') || null;
    if (this.plasmaArrow) this.plasmaArrow.visible = false;

    // Melee weapon(s)
    if (mDef.dual) {
      this.meleeObj = this.assets.instantiateNode(mDef.url, 'BladeR');
      this.meleeObjL = this.assets.instantiateNode(mDef.url, 'BladeL');
    } else {
      this.meleeObj = this.assets.instantiate(mDef.url);
    }

    // Add blade trail markers
    this.bladeBaseRef.position.set(0, 0.22, 0);
    this.bladeTipRef.position.set(0, mDef.tipOffset || 1.2, 0);
    this.meleeObj.add(this.bladeBaseRef, this.bladeTipRef);

    // Exalted Blade radiant sheath aura
    if (this.exaltedAura?.parent) this.exaltedAura.parent.remove(this.exaltedAura);
    this.exaltedAura = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, mDef.tipOffset * 1.15, 0.04),
      new THREE.MeshBasicMaterial({
        name: 'Mat_Energy',
        color: this.palette.energy,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.exaltedAura.position.set(0, (mDef.tipOffset || 1.2) * 0.55 + 0.15, 0);
    this.exaltedAura.visible = this.exaltedActive;
    this.meleeObj.add(this.exaltedAura);

    this.setActiveWeaponMode(this.activeWeaponMode);
  }

  setActiveWeaponMode(mode) {
    this.activeWeaponMode = mode;
    const rDef = WEAPONS.ranged[this.rangedId];
    const mDef = WEAPONS.melee[this.meleeId];

    if (this.rangedObj) {
      if (mode === 'ranged') {
        const hand = rDef.hand === 'LeftHand' ? this.anchors.LeftHand : this.anchors.RightHand;
        hand?.add(this.rangedObj);
        const basis = new THREE.Matrix4();
        if (rDef.id === 'nataruk_bow') {
          // LeftHand (+X finger axis -> forward +Z when raised, +Z thumb axis -> vertical bow limbs +Y)
          basis.makeBasis(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(1, 0, 0)
          );
          this.rangedObj.position.set(0.07, 0, 0.02);
          this.rangedObj.rotation.setFromRotationMatrix(basis);
        } else {
          // RightHand (-X finger axis -> forward +Z when raised, +Z thumb axis -> top optic/mag +Y)
          basis.makeBasis(
            new THREE.Vector3(0, -1, 0),
            new THREE.Vector3(0, 0, 1),
            new THREE.Vector3(-1, 0, 0)
          );
          this.rangedObj.position.set(-0.07, 0, 0.02);
          this.rangedObj.rotation.setFromRotationMatrix(basis);
        }
      } else {
        // Holster ranged weapon on back
        this.anchors.Spine2?.add(this.rangedObj);
        this.rangedObj.position.set(0.14, 0.10, -0.22);
        this.rangedObj.rotation.set(0.3, -Math.PI * 0.48, 0.65);
      }
    }

    if (this.meleeObj) {
      if (mode === 'melee') {
        this.anchors.RightHand?.add(this.meleeObj);
        this.meleeObj.position.set(-0.06, 0, 0.03);
        this.meleeObj.rotation.set(Math.PI * 0.5, 0, 0.18);
        if (this.meleeObjL) {
          this.anchors.LeftHand?.add(this.meleeObjL);
          this.meleeObjL.position.set(0.06, 0, 0.03);
          this.meleeObjL.rotation.set(Math.PI * 0.5, 0, -0.18);
        }
      } else {
        // Holster melee weapon diagonally across back
        this.anchors.Spine2?.add(this.meleeObj);
        if (mDef.dual) {
          this.meleeObj.position.set(0.16, -0.18, -0.21);
          this.meleeObj.rotation.set(0.12, 0, -0.6);
          if (this.meleeObjL) {
            this.anchors.Spine2?.add(this.meleeObjL);
            this.meleeObjL.position.set(-0.16, -0.18, -0.21);
            this.meleeObjL.rotation.set(0.12, 0, 0.6);
          }
        } else {
          this.meleeObj.position.set(-0.22, -0.28, -0.22);
          this.meleeObj.rotation.set(0.16, 0, -0.62);
        }
      }
    }
  }

  applyPalette(palette) {
    this.palette = { ...palette };
    this.baseSurfaceMat.color.set(palette.primary);
    this.baseJointMat.color.set(palette.secondary);
    this.baseJointMat.emissive.set(palette.energy);
    this.baseJointMat.emissiveIntensity = 0.95;

    for (const p of this.classParts) this.assets.applyPalette(p, palette);
    for (const p of this.armorParts) this.assets.applyPalette(p, palette);
    if (this.rangedObj) this.assets.applyPalette(this.rangedObj, palette);
    if (this.meleeObj) this.assets.applyPalette(this.meleeObj, palette);
    if (this.meleeObjL) this.assets.applyPalette(this.meleeObjL, palette);
    for (const r of this.ribbons) {
      if (r.mesh.material.name === 'Mat_Energy') {
        r.mesh.material.color.set(palette.energy);
        r.mesh.material.emissive.set(palette.energy);
      } else if (r.mesh.material.name === 'Mat_Metallic') {
        r.mesh.material.color.set(palette.metallic);
      } else {
        r.mesh.material.color.set(palette.secondary);
      }
    }
    if (this.exaltedAura) this.exaltedAura.material.color.set(palette.energy);
  }

  setCloak(active) {
    this.cloakActive = active;
    this.rig.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          m.transparent = active || (m.name === 'Mat_Energy' && m.opacity < 1);
          m.opacity = active ? 0.28 : 1.0;
        }
      }
    });
    for (const r of this.ribbons) {
      r.mesh.visible = !active;
    }
  }

  setExalted(active) {
    this.exaltedActive = active;
    if (this.exaltedAura) this.exaltedAura.visible = active;
    if (active) this.setActiveWeaponMode('melee');
  }

  setAegis(active) {
    this.aegisGroup.visible = active;
  }

  getBladeWorldSegment(baseOut, tipOut) {
    this.bladeBaseRef.getWorldPosition(baseOut);
    this.bladeTipRef.getWorldPosition(tipOut);
  }

  getMuzzleWorldPos(out) {
    if (this.rangedObj && this.activeWeaponMode === 'ranged') {
      out.set(0, 0.06, 0.72).applyMatrix4(this.rangedObj.matrixWorld);
    } else {
      this.root.getWorldPosition(out);
      out.y += 1.38;
    }
    return out;
  }

  fadeToAction(name, duration = 0.2) {
    if (this.currentActionName === name) return;
    const next = this.actions[name];
    const prev = this.actions[this.currentActionName];
    if (!next) return;
    next.reset().fadeIn(duration).play();
    if (prev && prev !== next) prev.fadeOut(duration);
    this.currentActionName = name;
  }

  update(dt, elapsed, velocity, grounded, speedRatio) {
    // 1. Update base skeletal animation
    if (speedRatio > 0.65 && grounded) {
      this.fadeToAction('run', 0.16);
      this.mixer.timeScale = 1.0 + (speedRatio - 0.65) * 0.45;
    } else if (speedRatio > 0.08 && grounded) {
      this.fadeToAction('walk', 0.18);
      this.mixer.timeScale = 0.95;
    } else {
      this.fadeToAction('idle', 0.22);
      this.mixer.timeScale = 1.0;
    }
    this.mixer.update(dt);

    // 2. Sorcerer subtle levitation hover bob
    const baseHover = CLASSES[this.classId].physique.hoverOffset || 0;
    this.modelGroup.position.y = baseHover + (baseHover > 0 ? Math.sin(elapsed * 2.6) * 0.045 : 0);

    // 3. Additive post-mixer Warframe Combat Poses
    const p = this.combatPose;
    this.modelGroup.rotation.set(0, 0, 0);

    // Bullet Jump 360 corkscrew spin
    if (p.bulletJumpTimer > 0) {
      p.bulletJumpTimer -= dt;
      p.bulletJumpSpin += dt * 16.5;
      this.modelGroup.rotation.x = 0.55;
      this.modelGroup.rotation.z = p.bulletJumpSpin;
    }

    // Slide low combat crouch
    if (p.slideWeight > 0.01) {
      if (this.bones.Hips) this.bones.Hips.position.y *= (1 - 0.42 * p.slideWeight);
      if (this.bones.Spine) this.bones.Spine.rotation.x -= 0.45 * p.slideWeight;
      if (this.bones.RightUpLeg) this.bones.RightUpLeg.rotation.x += 0.85 * p.slideWeight;
      if (this.bones.LeftUpLeg) this.bones.LeftUpLeg.rotation.x -= 0.55 * p.slideWeight;
    }

    // Melee 3-Stage Combo Slash Arcs & Ground Slam
    if (p.meleeTimer > 0) {
      p.meleeTimer = Math.max(0, p.meleeTimer - dt);
      const t = 1 - p.meleeTimer / p.meleeDuration;
      const swing = Math.sin(Math.min(1, t * 1.15) * Math.PI);

      if (p.slamActive) {
        if (this.bones.Spine1) this.bones.Spine1.rotation.x += 0.65 * swing;
        if (this.bones.RightArm) {
          this.bones.RightArm.rotation.x -= 1.8 * (1 - t);
          this.bones.RightArm.rotation.z -= 0.35;
        }
      } else if (p.meleeStage === 0) {
        // Horizontal cleave
        if (this.bones.Spine1) this.bones.Spine1.rotation.y += (t - 0.5) * 1.45;
        if (this.bones.RightArm) {
          this.bones.RightArm.rotation.x -= 0.75;
          this.bones.RightArm.rotation.z -= (t - 0.5) * 2.2;
        }
        if (this.bones.LeftArm && this.meleeObjL) {
          this.bones.LeftArm.rotation.x -= 0.65;
          this.bones.LeftArm.rotation.z += (t - 0.5) * 2.0;
        }
      } else if (p.meleeStage === 1) {
        // Rising reverse slash
        if (this.bones.Spine1) this.bones.Spine1.rotation.y -= (t - 0.5) * 1.55;
        if (this.bones.RightArm) {
          this.bones.RightArm.rotation.x -= 0.25 + (1 - t) * 1.2;
          this.bones.RightArm.rotation.z += (t - 0.5) * 2.1;
        }
      } else {
        // 360 Heavy Spin Finisher
        this.modelGroup.rotation.y = t * Math.PI * 2;
        if (this.bones.Spine1) this.bones.Spine1.rotation.x += 0.25 * swing;
        if (this.bones.RightArm) {
          this.bones.RightArm.rotation.x -= 0.95;
          this.bones.RightArm.rotation.z -= 0.85;
        }
      }
    } else if (this.activeWeaponMode === 'ranged') {
      // Aim / Weapon Ready upper-body pose
      const aw = Math.max(0.38, p.aimWeight);
      if (WEAPONS.ranged[this.rangedId]?.id === 'nataruk_bow') {
        if (this.bones.LeftArm) {
          this.bones.LeftArm.rotation.x -= 1.2 * aw;
          this.bones.LeftArm.rotation.y += 0.15 * aw;
        }
        if (this.bones.RightArm) {
          this.bones.RightArm.rotation.x -= (0.9 + p.bowCharge * 0.35) * aw;
          this.bones.RightArm.rotation.y -= p.bowCharge * 0.45;
        }
        if (this.plasmaArrow) {
          this.plasmaArrow.visible = p.bowCharge > 0.05;
          this.plasmaArrow.position.z = -p.bowCharge * 0.28;
        }
      } else {
        if (this.bones.RightArm) {
          this.bones.RightArm.rotation.x -= (1.15 - p.aimPitch * 0.6) * aw;
          this.bones.RightArm.rotation.y -= 0.12 * aw;
        }
        if (this.bones.Spine2) {
          this.bones.Spine2.rotation.x += p.aimPitch * 0.32 * aw;
        }
      }
    }

    // Ability cast animations
    if (p.castTimer > 0) {
      p.castTimer = Math.max(0, p.castTimer - dt);
      const w = Math.sin((p.castTimer / 0.45) * Math.PI);
      if (p.castType === 'radial') {
        if (this.bones.LeftArm) this.bones.LeftArm.rotation.z += 1.1 * w;
        if (this.bones.RightArm) this.bones.RightArm.rotation.z -= 1.1 * w;
        if (this.bones.Spine1) this.bones.Spine1.rotation.x -= 0.35 * w;
      } else {
        if (this.bones.LeftArm) this.bones.LeftArm.rotation.x -= 1.35 * w;
        if (this.bones.Spine2) this.bones.Spine2.rotation.y -= 0.35 * w;
      }
    }

    if (p.channelBeam) {
      if (this.bones.RightArm) this.bones.RightArm.rotation.x -= 1.35;
      if (this.bones.LeftArm) this.bones.LeftArm.rotation.x -= 1.35;
    }

    // Rotate Iron Aegis hex shields
    if (this.aegisGroup.visible) {
      this.aegisGroup.rotation.y += dt * 1.45;
      this.aegisGroup.position.y = Math.sin(elapsed * 2.5) * 0.08;
    }

    // Pulse Exalted Blade aura
    if (this.exaltedAura && this.exaltedAura.visible) {
      this.exaltedAura.scale.x = 1 + Math.sin(elapsed * 22) * 0.22;
    }

    // 4. Update dynamic cloth/energy Syandana ribbons
    const flow = CLASSES[this.classId].physique.syandanaType === 'streamers';
    for (let i = 0; i < this.ribbons.length; i++) {
      this.ribbons[i].update(dt, elapsed, this.anchors.Spine2, velocity, i * 1.7, flow);
    }
  }
}

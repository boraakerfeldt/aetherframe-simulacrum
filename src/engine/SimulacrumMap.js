import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { ARENA_ASSETS } from '../data/catalog.js';

export class SimulacrumMap {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.platforms = []; // { minX, maxX, minZ, maxZ, topY }
    this.walls = [];     // { minX, maxX, minZ, maxZ, maxY, minY }
    this.ramps = [];     // { minX, maxX, minZ, maxZ, startZ, endZ, startY, endY }
    this.jumpPads = [];  // { x, z, y, radius, boostY, mesh }
    this.skyRings = [];
    this.energyMats = [];
    this.arsenalPos = new THREE.Vector3(0, 0.25, 20);
    this.reflector = null;
    this.dustPoints = null;

    this._buildSkyDome();
    this._buildCelestialRings();
    this._buildArenaFloor();
    this._buildPropsAndParkour();
    this._buildVoidDust();
  }

  _buildSkyDome() {
    const skyGeo = new THREE.SphereGeometry(260, 48, 32);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uAccent: { value: new THREE.Color('#2ce8ff') }
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uAccent;
        varying vec3 vWorldDir;
        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float noise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z
          );
        }
        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 low = vec3(0.03, 0.04, 0.09);
          vec3 mid = vec3(0.06, 0.09, 0.19);
          vec3 zenith = vec3(0.02, 0.03, 0.08);
          vec3 col = mix(low, mid, smoothstep(0.32, 0.55, h));
          col = mix(col, zenith, smoothstep(0.55, 1.0, h));

          // Swirling Orokin Void Nebula bands
          float n1 = noise(d * 3.8 + vec3(uTime * 0.015, 0.0, uTime * 0.01));
          float n2 = noise(d * 7.5 - vec3(0.0, uTime * 0.012, uTime * 0.02));
          float band = smoothstep(0.42, 0.85, n1 * 0.65 + n2 * 0.35) * smoothstep(-0.08, 0.45, d.y);
          vec3 nebA = mix(vec3(0.28, 0.14, 0.52), uAccent * 0.65, n2);
          col += nebA * band * 0.48;

          // Horizon golden-cyan atmospheric ring
          float horizon = exp(-abs(d.y) * 14.0);
          col += mix(vec3(0.75, 0.54, 0.22), uAccent, 0.45) * horizon * 0.28;

          // Sharp stars
          vec3 sg = floor(d * 240.0);
          float star = hash(sg);
          if (star > 0.9965 && d.y > -0.05) {
            float tw = 0.65 + 0.35 * sin(uTime * 3.0 + star * 100.0);
            col += vec3(1.0, 0.96, 0.9) * tw * 1.4;
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyMat = skyMat;
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));
  }

  _buildCelestialRings() {
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#e5bc62',
      metalness: 0.96,
      roughness: 0.16
    });
    const energyMat = new THREE.MeshBasicMaterial({ color: '#2ce8ff' });
    this.energyMats.push(energyMat);

    const configs = [
      { r: 68, tube: 0.65, y: 22, tilt: [0.35, 0, 0.18], speed: 0.04 },
      { r: 82, tube: 0.45, y: 18, tilt: [-0.28, 0.2, -0.25], speed: -0.025 },
      { r: 54, tube: 0.35, y: 34, tilt: [0.65, -0.3, 0.4], speed: 0.055 }
    ];
    for (const c of configs) {
      const grp = new THREE.Group();
      grp.position.set(0, c.y, -10);
      grp.rotation.set(...c.tilt);
      grp.add(new THREE.Mesh(new THREE.TorusGeometry(c.r, c.tube, 12, 128), goldMat));
      grp.add(new THREE.Mesh(new THREE.TorusGeometry(c.r - 1.4, c.tube * 0.28, 8, 96), energyMat));
      grp.userData.rotSpeed = c.speed;
      this.scene.add(grp);
      this.skyRings.push(grp);
    }

    // Floating Orokin distant monolith spires
    const spireMat = new THREE.MeshStandardMaterial({ color: '#141926', metalness: 0.7, roughness: 0.3 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const dist = 62 + (i % 3) * 14;
      const h = 28 + (i % 4) * 12;
      const spire = new THREE.Mesh(new THREE.OctahedronGeometry(2.6, 0), spireMat);
      spire.scale.set(1, h / 4.5, 1);
      spire.position.set(Math.cos(a) * dist, -4 + (i % 3) * 6, Math.sin(a) * dist);
      this.scene.add(spire);
    }
  }

  _createFloorTexture() {
    const S = 512;
    const canvas = document.createElement('canvas');
    canvas.width = S; canvas.height = S;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0d1220';
    ctx.fillRect(0, 0, S, S);

    // Subtle stone grain
    for (let i = 0; i < 4000; i++) {
      const x = Math.random() * S;
      const y = Math.random() * S;
      const v = 14 + Math.floor(Math.random() * 18);
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 12})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Geometric Orokin hexagonal / beveled square grid
    ctx.strokeStyle = 'rgba(218, 178, 92, 0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, S - 8, S - 8);

    ctx.strokeStyle = 'rgba(218, 178, 92, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, S - 72, S - 72);

    ctx.beginPath();
    ctx.moveTo(0, S / 2); ctx.lineTo(S, S / 2);
    ctx.moveTo(S / 2, 0); ctx.lineTo(S / 2, S);
    ctx.stroke();

    // Inner diamond gold inlay
    ctx.strokeStyle = 'rgba(232, 192, 100, 0.42)';
    ctx.beginPath();
    ctx.moveTo(S / 2, 48); ctx.lineTo(S - 48, S / 2);
    ctx.lineTo(S / 2, S - 48); ctx.lineTo(48, S / 2);
    ctx.closePath();
    ctx.stroke();

    // Tiny corner cyan circuit ticks
    ctx.fillStyle = 'rgba(46, 232, 255, 0.55)';
    ctx.fillRect(S / 2 - 4, 20, 8, 22);
    ctx.fillRect(S / 2 - 4, S - 42, 8, 22);
    ctx.fillRect(20, S / 2 - 4, 22, 8);
    ctx.fillRect(S - 42, S / 2 - 4, 22, 8);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  _buildArenaFloor() {
    const SIZE = 74;
    // Planar real-time reflector beneath semi-transparent polished obsidian tile
    const refGeo = new THREE.PlaneGeometry(SIZE, SIZE);
    this.reflector = new Reflector(refGeo, {
      clipBias: 0.004,
      textureWidth: Math.min(1024, Math.floor(window.innerWidth * 0.65)),
      textureHeight: Math.min(1024, Math.floor(window.innerHeight * 0.65)),
      color: 0x5c6882
    });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.y = -0.015;
    this.scene.add(this.reflector);

    const tileTex = this._createFloorTexture();
    const floorMat = new THREE.MeshPhysicalMaterial({
      map: tileTex,
      color: '#182033',
      metalness: 0.52,
      roughness: 0.20,
      clearcoat: 0.65,
      clearcoatRoughness: 0.16,
      transparent: true,
      opacity: 0.80
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Outer solid platform skirt so edges look thick and monumental
    const skirtMat = new THREE.MeshStandardMaterial({ color: '#111626', metalness: 0.6, roughness: 0.35 });
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(SIZE + 2.4, 2.8, SIZE + 2.4), skirtMat);
    skirt.position.y = -1.42;
    this.scene.add(skirt);

    // Glowing gold & energy perimeter trim
    const goldMat = new THREE.MeshStandardMaterial({ color: '#e6bc60', metalness: 0.96, roughness: 0.16 });
    const emMat = new THREE.MeshBasicMaterial({ color: '#2ce8ff' });
    this.energyMats.push(emMat);

    const half = SIZE / 2 + 0.35;
    const sides = [
      [0, half, SIZE + 0.9, 0.55],
      [0, -half, SIZE + 0.9, 0.55],
      [half, 0, 0.55, SIZE + 0.9],
      [-half, 0, 0.55, SIZE + 0.9]
    ];
    for (const [x, z, w, d] of sides) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, d), goldMat);
      curb.position.set(x, 0.14, z);
      this.scene.add(curb);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(w * 0.99, 0.08, d * 0.99), emMat);
      glow.position.set(x, 0.37, z);
      this.scene.add(glow);
    }

    // Center tactical ring inlaid on floor
    const centerRing = new THREE.Mesh(new THREE.RingGeometry(8.6, 8.95, 64), goldMat);
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.set(0, 0.015, 0);
    this.scene.add(centerRing);
    const centerGlow = new THREE.Mesh(new THREE.RingGeometry(8.2, 8.34, 64), emMat);
    centerGlow.rotation.x = -Math.PI / 2;
    centerGlow.position.set(0, 0.018, 0);
    this.scene.add(centerGlow);
  }

  _buildPropsAndParkour() {
    const obsidianMat = new THREE.MeshPhysicalMaterial({
      color: '#181e2e',
      metalness: 0.45,
      roughness: 0.28,
      clearcoat: 0.5
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#e6bc60',
      metalness: 0.96,
      roughness: 0.16
    });
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: '#2ce8ff',
      emissive: '#2ce8ff',
      emissiveIntensity: 1.6,
      transparent: true,
      opacity: 0.45,
      roughness: 0.1
    });
    this.energyMats.push(bridgeMat);

    // 1. Arsenal Pad GLB at south spawn dais (0, 0, 20)
    const pad = this.assets.instantiate(ARENA_ASSETS.arsenalPad);
    pad.position.set(0, 0.0, 20);
    this._enableShadows(pad);
    this.scene.add(pad);
    // Volumetric light ring column subtly floating
    const padLight = new THREE.Mesh(
      new THREE.CylinderGeometry(2.35, 2.35, 0.9, 40, 1, true),
      new THREE.MeshBasicMaterial({ color: '#2ce8ff', transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })
    );
    padLight.position.set(0, 0.72, 20);
    this.energyMats.push(padLight.material);
    this.scene.add(padLight);

    // 2. Perimeter Simulacrum Monolith Pillars GLB
    const pillarCoords = [
      [-26, -24], [0, -28], [26, -24],
      [-28, 0], [28, 0],
      [-26, 24], [26, 24],
      [-14, -22], [14, -22]
    ];
    for (const [x, z] of pillarCoords) {
      const p = this.assets.instantiate(ARENA_ASSETS.pillar);
      p.position.set(x, 0, z);
      p.scale.setScalar(0.95);
      this._enableShadows(p);
      this.scene.add(p);
      this.walls.push({ minX: x - 0.95, maxX: x + 0.95, minZ: z - 0.95, maxZ: z + 0.95, minY: 0, maxY: 8.5 });
    }

    // Helper for elevated parkour platforms
    const addPlatform = (x, z, w, d, topY, thickness = 0.55) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, thickness, d), obsidianMat);
      mesh.position.set(x, topY - thickness / 2, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.1, d + 0.14), goldMat);
      trim.position.set(x, topY - 0.04, z);
      this.scene.add(trim);

      this.platforms.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, topY });
    };

    // Parkour Tier 1 (Left & Right Flanking Ledges at +2.6m)
    addPlatform(-16, 4, 8, 12, 2.6, 2.6);
    addPlatform(16, 4, 8, 12, 2.6, 2.6);

    // Parkour Tier 2 (High Sniper / Glide Ledges at +5.4m)
    addPlatform(-17, -10, 9, 9, 5.4, 0.7);
    addPlatform(17, -10, 9, 9, 5.4, 0.7);

    // Support pillars under high ledges
    for (const sx of [-17, 17]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 5.0, 8), obsidianMat);
      col.position.set(sx, 2.5, -10);
      col.castShadow = true;
      this.scene.add(col);
    }

    // Parkour Tier 3 (Central Elevated Sky-Bridge / Command Platform at +8.5m)
    addPlatform(0, -18, 12, 6, 8.5, 0.65);

    // Hard-light energy bridge connecting Left <-> Right at +5.4m
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(25, 0.18, 2.6), bridgeMat);
    bridge.position.set(0, 5.31, -10);
    this.scene.add(bridge);
    this.platforms.push({ minX: -12.5, maxX: 12.5, minZ: -11.3, maxZ: -8.7, topY: 5.4 });

    // Low vault cover walls around combat range
    const coverBlocks = [
      [-6.5, 4.5, 4.2, 1.1, 1.3],
      [6.5, 4.5, 4.2, 1.1, 1.3],
      [0, 10.5, 5.0, 0.9, 1.0]
    ];
    for (const [x, z, w, d, h] of coverBlocks) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), obsidianMat);
      blk.position.set(x, h / 2, z);
      blk.castShadow = true;
      blk.receiveShadow = true;
      this.scene.add(blk);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.08, d + 0.08), goldMat);
      cap.position.set(x, h + 0.02, z);
      this.scene.add(cap);
      this.platforms.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, topY: h });
      this.walls.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: 0, maxY: h - 0.1 });
    }

    // Sloped ramps onto Tier 1 ledges (facing +Z so easy walk/slide up)
    const addRamp = (x, startZ, endZ, startY, endY, width) => {
      const dz = Math.abs(endZ - startZ);
      const dy = endY - startY;
      const len = Math.hypot(dz, dy);
      const angle = Math.atan2(dy, dz);
      const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.35, len), obsidianMat);
      rampMesh.position.set(x, (startY + endY) / 2 - 0.12, (startZ + endZ) / 2);
      rampMesh.rotation.x = startZ > endZ ? angle : -angle;
      rampMesh.receiveShadow = true;
      rampMesh.castShadow = true;
      this.scene.add(rampMesh);
      this.ramps.push({
        minX: x - width / 2,
        maxX: x + width / 2,
        minZ: Math.min(startZ, endZ),
        maxZ: Math.max(startZ, endZ),
        startZ,
        endZ,
        startY,
        endY
      });
    };
    addRamp(-16, 15.5, 9.8, 0, 2.6, 4.2);
    addRamp(16, 15.5, 9.8, 0, 2.6, 4.2);

    // Jump Pads launching vertically to Tier 2 & Tier 3
    const padCoords = [
      { x: -16, z: -3.2, y: 0, boostY: 18.5 },
      { x: 16, z: -3.2, y: 0, boostY: 18.5 },
      { x: 0, z: -13.0, y: 0, boostY: 22.5 }
    ];
    for (const jp of padCoords) {
      const grp = new THREE.Group();
      grp.position.set(jp.x, jp.y + 0.06, jp.z);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.65, 0.12, 24), goldMat);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.15, 24), new THREE.MeshBasicMaterial({ color: '#2ce8ff' }));
      this.energyMats.push(core.material);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 8, 32), new THREE.MeshBasicMaterial({ color: '#2ce8ff', transparent: true, opacity: 0.8 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.25;
      grp.add(base, core, ring);
      this.scene.add(grp);
      this.jumpPads.push({ ...jp, radius: 1.45, ring });
    }
  }

  _buildVoidDust() {
    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 84;
      pos[i * 3 + 1] = 0.5 + Math.random() * 24;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 84;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#5beaff',
      size: 0.18,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.energyMats.push(mat);
    this.dustPoints = new THREE.Points(geo, mat);
    this.scene.add(this.dustPoints);
  }

  _enableShadows(obj) {
    obj.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  setAccentColor(hex) {
    const col = new THREE.Color(hex);
    if (this.skyMat) this.skyMat.uniforms.uAccent.value.copy(col);
    for (const m of this.energyMats) {
      if (m.color) m.color.copy(col);
      if (m.emissive) m.emissive.copy(col);
    }
  }

  setReflectorVisible(visible) {
    if (this.reflector) this.reflector.visible = visible;
  }

  getGroundHeight(x, z, currentY) {
    let h = 0;
    // Check Arsenal pad dais
    const distPad = Math.hypot(x - 0, z - 20);
    if (distPad < 3.45 && currentY >= -0.2) {
      h = Math.max(h, distPad < 2.6 ? 0.24 : 0.14);
    }
    // Check elevated platforms
    for (const p of this.platforms) {
      if (x >= p.minX - 0.3 && x <= p.maxX + 0.3 && z >= p.minZ - 0.3 && z <= p.maxZ + 0.3) {
        if (currentY >= p.topY - 0.55) {
          h = Math.max(h, p.topY);
        }
      }
    }
    // Check sloped ramps
    for (const r of this.ramps) {
      if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        const t = Math.min(1, Math.max(0, (z - r.startZ) / (r.endZ - r.startZ)));
        const ry = r.startY + (r.endY - r.startY) * t;
        if (currentY >= ry - 0.85) {
          h = Math.max(h, ry);
        }
      }
    }
    return h;
  }

  resolveWallCollisions(pos, radius = 0.45) {
    // Arena boundary clamp
    const bound = 35.6;
    if (pos.x < -bound) pos.x = -bound;
    if (pos.x > bound) pos.x = bound;
    if (pos.z < -bound) pos.z = -bound;
    if (pos.z > bound) pos.z = bound;

    for (const w of this.walls) {
      if (pos.y + 1.5 < w.minY || pos.y > w.maxY) continue;
      const cx = Math.max(w.minX, Math.min(pos.x, w.maxX));
      const cz = Math.max(w.minZ, Math.min(pos.z, w.maxZ));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          pos.z += radius;
        }
      }
    }
  }

  checkJumpPads(pos) {
    for (const jp of this.jumpPads) {
      const dist = Math.hypot(pos.x - jp.x, pos.z - jp.z);
      if (dist < jp.radius && Math.abs(pos.y - jp.y) < 0.7) {
        return jp.boostY;
      }
    }
    return 0;
  }

  update(dt, elapsed) {
    if (this.skyMat) this.skyMat.uniforms.uTime.value = elapsed;
    for (const ring of this.skyRings) {
      ring.rotation.z += ring.userData.rotSpeed * dt;
    }
    for (const jp of this.jumpPads) {
      jp.ring.position.y = 0.25 + ((elapsed * 2.2) % 1.2);
      const s = 0.9 + ((elapsed * 2.2) % 1.2) * 0.45;
      jp.ring.scale.setScalar(s);
    }
    if (this.dustPoints) {
      this.dustPoints.rotation.y += dt * 0.02;
    }
  }
}

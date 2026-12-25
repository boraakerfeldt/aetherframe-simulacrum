import * as THREE from 'three';
import { ARENA_ASSETS } from '../data/catalog.js';

export class EnemyManager {
  constructor(scene, assets, vfx, map, onDamageNumber, onHitPlayer) {
    this.scene = scene;
    this.assets = assets;
    this.vfx = vfx;
    this.map = map;
    this.onDamageNumber = onDamageNumber;
    this.onHitPlayer = onHitPlayer;

    this.enemies = [];
    this.enemyProjectiles = [];
    this.pauseAI = false;

    this._spawnTrainingDummies();
  }

  _spawnTrainingDummies() {
    // 3 Static Regenerating Training Dummies downrange
    const configs = [
      { x: -6.5, z: -6.0, name: 'Light Assassin Dummy', maxHp: 1200, maxShield: 0, armor: 80, color: '#e8bd5e', energy: '#ff8a2a', scale: 0.98 },
      { x: 0.0, z: -7.5, name: 'Heavy Knight Dummy', maxHp: 2600, maxShield: 400, armor: 520, color: '#3a4256', energy: '#ff345e', scale: 1.12 },
      { x: 6.5, z: -6.0, name: 'Shielded Colossus', maxHp: 3200, maxShield: 1400, armor: 300, color: '#dde6f2', energy: '#2ce8ff', scale: 1.18 }
    ];

    for (const c of configs) {
      const { root, animations } = this.assets.cloneRiggedCharacter();
      root.scale.setScalar(c.scale);
      root.position.set(c.x, 0, c.z);
      root.rotation.y = 0; // Face player downrange (+Z)

      // Apply corrupted metallic styling
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const tag = ((obj.name || '') + ' ' + (obj.material?.name || '')).toLowerCase();
        const isSurface = tag.includes('surface') || (!tag.includes('joint') && (obj.geometry?.attributes?.position?.count || 0) > 8000);
        obj.material = new THREE.MeshPhysicalMaterial({
          color: isSurface ? c.color : '#171c29',
          metalness: 0.65,
          roughness: 0.28,
          clearcoat: isSurface ? 0.65 : 0.2,
          emissive: new THREE.Color(c.energy),
          emissiveIntensity: isSurface ? 0.08 : 0.55
        });
      });

      // Attach dummy crown halo
      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.025, 8, 24),
        new THREE.MeshBasicMaterial({ color: c.energy })
      );
      crown.position.set(0, 1.98, 0);
      crown.rotation.x = Math.PI / 2;
      root.add(crown);

      const mixer = new THREE.AnimationMixer(root);
      const idle = animations.find((a) => a.name.toLowerCase().includes('idle')) || animations[0];
      if (idle) mixer.clipAction(idle).play();

      this.scene.add(root);
      this.enemies.push({
        id: Math.random().toString(36).slice(2),
        name: c.name,
        kind: 'dummy',
        root,
        mixer,
        hp: c.maxHp,
        maxHp: c.maxHp,
        shield: c.maxShield,
        maxShield: c.maxShield,
        armor: c.armor,
        homePos: new THREE.Vector3(c.x, 0, c.z),
        height: 1.9 * c.scale,
        radius: 0.65,
        regenTimer: 0,
        hitFlash: 0,
        bleedTimer: 0,
        bleedDmg: 0,
        attackTimer: 99,
        alive: true
      });
    }
  }

  spawnWave(troopers = 3, drones = 2) {
    // Spawn animated Corrupted Exo-Troopers
    for (let i = 0; i < troopers; i++) {
      const angle = (Math.random() - 0.5) * Math.PI * 0.9;
      const dist = 14 + Math.random() * 10;
      const x = Math.sin(angle) * dist;
      const z = -Math.cos(angle) * dist;

      const { root, animations } = this.assets.cloneRiggedCharacter();
      root.position.set(x, 0, z);
      root.scale.setScalar(1.0);
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        const tag = ((obj.name || '') + ' ' + (obj.material?.name || '')).toLowerCase();
        const isSurface = tag.includes('surface') || (!tag.includes('joint') && (obj.geometry?.attributes?.position?.count || 0) > 8000);
        obj.material = new THREE.MeshPhysicalMaterial({
          color: isSurface ? '#2c2233' : '#120e18',
          metalness: 0.55,
          roughness: 0.3,
          clearcoat: isSurface ? 0.6 : 0.2,
          emissive: new THREE.Color('#ff4c29'),
          emissiveIntensity: isSurface ? 0.12 : 0.85
        });
      });

      const mixer = new THREE.AnimationMixer(root);
      const run = animations.find((a) => a.name.toLowerCase().includes('run')) || animations[0];
      if (run) mixer.clipAction(run).play();

      this.scene.add(root);
      this.vfx.spawnShockwave(new THREE.Vector3(x, 0.05, z), '#ff4c29', 3.5, 0.5);
      this.enemies.push({
        id: Math.random().toString(36).slice(2),
        name: 'Corrupted Exo-Trooper',
        kind: 'trooper',
        root,
        mixer,
        hp: 950,
        maxHp: 950,
        shield: 240,
        maxShield: 240,
        armor: 220,
        height: 1.85,
        radius: 0.6,
        hitFlash: 0,
        bleedTimer: 0,
        bleedDmg: 0,
        attackTimer: 1.2 + Math.random() * 1.4,
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        alive: true
      });
    }

    // Spawn hovering Void Sentinel Drones GLB
    for (let i = 0; i < drones; i++) {
      const x = (Math.random() - 0.5) * 24;
      const z = -10 - Math.random() * 14;
      const y = 3.2 + Math.random() * 2.2;
      const drone = this.assets.instantiate(ARENA_ASSETS.drone);
      drone.position.set(x, y, z);
      this.assets.applyPalette(drone, {
        primary: '#e8e2d8',
        secondary: '#1d2230',
        tertiary: '#3a3f52',
        metallic: '#e5bc60',
        energy: '#ff4838'
      });
      this.scene.add(drone);
      this.vfx.spawnNovaSphere(new THREE.Vector3(x, y, z), '#ff4838', 2.4, 0.4);
      this.enemies.push({
        id: Math.random().toString(36).slice(2),
        name: 'Void Sentinel Drone',
        kind: 'drone',
        root: drone,
        mixer: null,
        hp: 650,
        maxHp: 650,
        shield: 420,
        maxShield: 420,
        armor: 60,
        baseY: y,
        height: 0.9,
        radius: 0.85,
        hitFlash: 0,
        bleedTimer: 0,
        bleedDmg: 0,
        attackTimer: 0.9 + Math.random() * 1.2,
        phase: Math.random() * Math.PI * 2,
        alive: true
      });
    }
  }

  clearWaveEnemies() {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.kind !== 'dummy') {
        this.scene.remove(e.root);
        this.enemies.splice(i, 1);
      }
    }
    for (const p of this.enemyProjectiles) this.scene.remove(p.mesh);
    this.enemyProjectiles.length = 0;
  }

  getActiveWaveCount() {
    return this.enemies.filter((e) => e.kind !== 'dummy' && e.alive).length;
  }

  applyDamage(enemy, rawDmg, critTier = 0, element = 'slash', worldPos = null) {
    if (!enemy || !enemy.alive) return 0;

    // Warframe-style armor mitigation & shield stripping
    let dmg = rawDmg;
    const hitPos = worldPos ? worldPos.clone() : enemy.root.position.clone().add(new THREE.Vector3(0, enemy.height * 0.65, 0));

    if (enemy.shield > 0) {
      const shieldTake = Math.min(enemy.shield, dmg);
      enemy.shield -= shieldTake;
      dmg -= shieldTake;
      if (shieldTake > 0 && dmg <= 0) {
        this.onDamageNumber(hitPos, Math.round(shieldTake), critTier, 'shield');
      }
    }

    if (dmg > 0) {
      const mult = element === 'true' ? 1 : (300 / (300 + enemy.armor));
      const finalDmg = Math.max(1, Math.round(dmg * mult));
      enemy.hp -= finalDmg;
      this.onDamageNumber(hitPos, finalDmg, critTier, element);
      dmg = finalDmg;
    } else {
      dmg = Math.round(rawDmg);
    }

    enemy.hitFlash = 0.14;
    enemy.regenTimer = 3.2;

    if (enemy.hp <= 0) {
      if (enemy.kind === 'dummy') {
        enemy.hp = enemy.maxHp;
        enemy.shield = enemy.maxShield;
        this.vfx.spawnShockwave(enemy.root.position, '#2ce8ff', 2.8, 0.35);
      } else {
        enemy.alive = false;
        this.vfx.spawnSparks(hitPos, '#e8bd5e', 16, 12);
        this.vfx.spawnNovaSphere(hitPos, '#ff6830', 2.2, 0.3);
        this.vfx.spawnOrb(enemy.root.position, Math.random() > 0.35 ? 'energy' : 'health');
        this.scene.remove(enemy.root);
      }
    }

    return dmg;
  }

  getNearestEnemy(pos, maxDist = 28) {
    let best = null;
    let bestD = maxDist;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = e.root.position.distanceTo(pos);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  update(dt, elapsed, playerPos, playerCloaked) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.mixer) e.mixer.update(dt);

      // Slash bleed DoT
      if (e.bleedTimer > 0) {
        e.bleedTimer -= dt;
        if (Math.random() < dt * 2.2) {
          this.applyDamage(e, e.bleedDmg, 0, 'true');
        }
      }

      // Hit flash visual feedback
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        const s = 1 + e.hitFlash * 0.16;
        if (e.kind === 'dummy') e.root.scale.setScalar((e.height / 1.9) * s);
      }

      // Dummy shield/HP regeneration
      if (e.kind === 'dummy') {
        e.root.position.lerp(e.homePos, Math.min(1, dt * 4));
        if (e.regenTimer > 0) {
          e.regenTimer -= dt;
        } else {
          e.shield = Math.min(e.maxShield, e.shield + e.maxShield * 0.5 * dt);
          e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.4 * dt);
        }
        continue;
      }

      if (this.pauseAI || playerCloaked) continue;

      const toPlayer = new THREE.Vector3().subVectors(playerPos, e.root.position);
      const dist = toPlayer.length();
      const yaw = Math.atan2(toPlayer.x, toPlayer.z);
      e.root.rotation.y = yaw;

      if (e.kind === 'trooper') {
        const dirXZ = new THREE.Vector3(toPlayer.x, 0, toPlayer.z).normalize();
        const right = new THREE.Vector3(-dirXZ.z, 0, dirXZ.x);
        if (dist > 9.5) {
          e.root.position.addScaledVector(dirXZ, 4.2 * dt);
        } else if (dist < 5.5) {
          e.root.position.addScaledVector(dirXZ, -2.5 * dt);
        }
        e.root.position.addScaledVector(right, e.strafeDir * 2.1 * dt);
        this.map.resolveWallCollisions(e.root.position, 0.5);
        e.root.position.y = this.map.getGroundHeight(e.root.position.x, e.root.position.z, e.root.position.y);
      } else if (e.kind === 'drone') {
        e.root.position.y = e.baseY + Math.sin(elapsed * 2.5 + e.phase) * 0.45;
        if (dist > 12) {
          e.root.position.addScaledVector(toPlayer.clone().normalize(), 3.8 * dt);
        }
      }

      // Enemy plasma volley
      e.attackTimer -= dt;
      if (e.attackTimer <= 0 && dist < 34) {
        e.attackTimer = e.kind === 'drone' ? 1.5 : 2.1;
        const origin = e.root.position.clone().add(new THREE.Vector3(0, e.kind === 'drone' ? 0 : 1.35, 0));
        const aimDir = playerPos.clone().add(new THREE.Vector3(0, 1.15, 0)).sub(origin).normalize();
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 8, 8),
          new THREE.MeshBasicMaterial({ color: '#ff5232' })
        );
        orb.position.copy(origin);
        this.scene.add(orb);
        this.enemyProjectiles.push({
          mesh: orb,
          vel: aimDir.multiplyScalar(22),
          life: 2.5,
          dmg: e.kind === 'drone' ? 32 : 46
        });
      }
    }

    // Update enemy projectiles
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const d = p.mesh.position.distanceTo(new THREE.Vector3(playerPos.x, playerPos.y + 1.0, playerPos.z));
      if (d < 0.85) {
        this.onHitPlayer(p.dmg);
        this.vfx.spawnSparks(p.mesh.position, '#ff5232', 6, 6);
        this.scene.remove(p.mesh);
        this.enemyProjectiles.splice(i, 1);
      } else if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.enemyProjectiles.splice(i, 1);
      }
    }
  }
}

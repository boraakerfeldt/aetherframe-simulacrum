import * as THREE from 'three';
import { CLASSES, WEAPONS } from '../data/catalog.js';

export class CombatSystem {
  constructor(character, player, cameraCtrl, enemyMgr, vfx, onDamageEvent) {
    this.character = character;
    this.player = player;
    this.cameraCtrl = cameraCtrl;
    this.enemyMgr = enemyMgr;
    this.vfx = vfx;
    this.onDamageEvent = onDamageEvent;

    this.fireCooldown = 0;
    this.meleeCooldown = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.meleeStage = 0;

    // Nataruk bow charging state
    this.mouseDown = false;
    this.bowCharge = 0;
    this.ammo = 120;

    // Ability cooldowns & active buffs
    this.cooldowns = [0, 0, 0, 0];
    this.exaltedTimer = 0;
    this.cloakTimer = 0;
    this.beamTimer = 0;

    // Hook ground slam damage
    this.player.onSlamLand = (pos) => this._dealSlamDamage(pos);
  }

  getCritTier(baseChance) {
    const bonus = this.cloakTimer > 0 ? 1.0 : 0;
    const total = baseChance + bonus;
    const guaranteed = Math.floor(total);
    const rem = total - guaranteed;
    return guaranteed + (Math.random() < rem ? 1 : 0);
  }

  _rollDamage(base, critChance, critMult) {
    const tier = this.getCritTier(critChance);
    const mult = tier === 0 ? 1 : (1 + tier * (critMult - 1));
    return { dmg: base * mult * (0.94 + Math.random() * 0.12), tier };
  }

  _dealSlamDamage(pos) {
    for (const e of this.enemyMgr.enemies) {
      if (!e.alive) continue;
      if (e.root.position.distanceTo(pos) < 8.5) {
        const { dmg, tier } = this._rollDamage(380 * (1 + Math.min(3, this.comboCount * 0.08)), 0.35, 2.5);
        this.enemyMgr.applyDamage(e, dmg, tier, 'void');
      }
    }
  }

  setMouseDown(down) {
    if (this.cameraCtrl.arsenalMode) return;
    if (this.mouseDown && !down && this.bowCharge > 0.15) {
      this._releaseBow();
    }
    this.mouseDown = down;
    if (down) {
      this.character.setActiveWeaponMode('ranged');
      this.character.combatPose.aimWeight = 1;
    }
  }

  _releaseBow() {
    const w = WEAPONS.ranged.nataruk_bow;
    const sweetSpot = this.bowCharge >= 0.70 && this.bowCharge <= 0.96;
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.cameraCtrl.getAimRay(origin, dir);
    const muzzle = this.character.getMuzzleWorldPos(new THREE.Vector3());

    const projColor = sweetSpot ? '#ff2c55' : this.character.palette.energy;
    const arrow = new THREE.Mesh(
      new THREE.CylinderGeometry(sweetSpot ? 0.16 : 0.08, sweetSpot ? 0.36 : 0.18, 2.2, 8),
      new THREE.MeshBasicMaterial({ color: projColor, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending })
    );
    arrow.rotation.x = Math.PI / 2;
    const grp = new THREE.Group();
    grp.position.copy(muzzle);
    grp.lookAt(origin.clone().addScaledVector(dir, 50));
    grp.add(arrow);

    const critBonus = sweetSpot ? 1.45 : 0.55;
    const dmgScale = sweetSpot ? 2.4 : (0.5 + this.bowCharge);
    this.vfx.addProjectile({
      mesh: grp,
      vel: origin.clone().addScaledVector(dir, 60).sub(muzzle).normalize().multiplyScalar(w.projectileSpeed),
      damage: w.damage * dmgScale,
      critChance: w.critChance + critBonus,
      critMult: w.critMult,
      pierce: true,
      hitIds: new Set(),
      life: 1.5,
      color: projColor,
      radius: sweetSpot ? 1.15 : 0.65
    });

    this.vfx.spawnSparks(muzzle, projColor, sweetSpot ? 18 : 8, 9);
    this.cameraCtrl.addShake(sweetSpot ? 0.24 : 0.10);
    this.bowCharge = 0;
    this.character.combatPose.bowCharge = 0;
  }

  _fireRanged() {
    const w = WEAPONS.ranged[this.character.rangedId];
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    this.cameraCtrl.getAimRay(origin, dir);
    // Tiny Warframe spread
    dir.x += (Math.random() - 0.5) * w.spread;
    dir.y += (Math.random() - 0.5) * w.spread;
    dir.normalize();

    const aimTarget = origin.clone().addScaledVector(dir, 60);
    const muzzle = this.character.getMuzzleWorldPos(new THREE.Vector3());
    const shotDir = aimTarget.sub(muzzle).normalize();

    const color = this.character.palette.energy;
    let mesh;
    if (w.id === 'arca_catalyst') {
      mesh = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.12, 8, 18, Math.PI),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
      );
      mesh.rotation.z = Math.PI / 2;
    } else {
      mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.08, 1.35),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending })
      );
    }
    const grp = new THREE.Group();
    grp.position.copy(muzzle);
    grp.lookAt(muzzle.clone().add(shotDir));
    grp.add(mesh);

    this.vfx.addProjectile({
      mesh: grp,
      vel: shotDir.multiplyScalar(w.projectileSpeed),
      damage: w.damage,
      critChance: w.critChance,
      critMult: w.critMult,
      pierce: !!w.pierce,
      hitIds: new Set(),
      life: w.id === 'arca_catalyst' ? 0.95 : 1.3,
      color,
      radius: w.id === 'arca_catalyst' ? 1.45 : 0.65
    });

    this.vfx.spawnSparks(muzzle, color, 4, 6);
    this.fireCooldown = 1 / w.fireRate;
    this.cameraCtrl.addShake(w.id === 'arca_catalyst' ? 0.12 : 0.03);
  }

  triggerMelee() {
    if (this.cameraCtrl.arsenalMode || this.meleeCooldown > 0) return;

    this.character.setActiveWeaponMode('melee');
    const w = WEAPONS.melee[this.character.meleeId];

    // Mid-air Heavy Ground Slam!
    if (!this.player.grounded && this.cameraCtrl.pitch < -0.25) {
      this.player.vel.y = -32;
      this.character.combatPose.slamActive = true;
      this.character.combatPose.meleeTimer = 0.45;
      this.character.combatPose.meleeDuration = 0.45;
      this.vfx.triggerTrail(0.45, this.character.palette.energy);
      this.meleeCooldown = 0.55;
      return;
    }

    const dur = 0.36 / w.speed;
    this.character.combatPose.meleeStage = this.meleeStage;
    this.character.combatPose.meleeDuration = dur;
    this.character.combatPose.meleeTimer = dur;
    this.meleeCooldown = dur * 0.85;
    this.vfx.triggerTrail(dur * 1.15, this.exaltedTimer > 0 ? '#ffd75e' : this.character.palette.energy);

    // Subtle forward lunge impulse
    const fwd = new THREE.Vector3();
    this.cameraCtrl.getForwardXZ(fwd);
    this.player.vel.addScaledVector(fwd, 5.5);

    // Exalted Blade launches radiant crescent wave!
    if (this.exaltedTimer > 0) {
      const wave = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.12, 8, 20, Math.PI),
        new THREE.MeshBasicMaterial({ color: this.character.palette.energy, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
      );
      wave.rotation.z = this.meleeStage === 1 ? -0.4 : (this.meleeStage === 2 ? 0 : 0.4);
      const grp = new THREE.Group();
      grp.position.copy(this.player.pos).add(new THREE.Vector3(0, 1.25, 0)).addScaledVector(fwd, 1.1);
      grp.lookAt(grp.position.clone().add(fwd));
      grp.add(wave);
      this.vfx.addProjectile({
        mesh: grp,
        vel: fwd.clone().multiplyScalar(42),
        damage: 420,
        critChance: 0.52,
        critMult: 2.8,
        pierce: true,
        hitIds: new Set(),
        life: 0.9,
        color: this.character.palette.energy,
        radius: 1.85
      });
    }

    // Immediate arc melee hit detection
    const comboMult = 1 + Math.min(11, Math.floor(this.comboCount / 5)) * 0.25;
    for (const e of this.enemyMgr.enemies) {
      if (!e.alive) continue;
      const toE = new THREE.Vector3().subVectors(e.root.position, this.player.pos);
      const dist = toE.length();
      if (dist <= w.range + e.radius) {
        const dot = toE.setY(0).normalize().dot(fwd);
        if (dot > -0.25 || this.meleeStage === 2 || dist < 2.2) {
          const { dmg, tier } = this._rollDamage(w.damage * comboMult * (this.meleeStage === 2 ? 1.45 : 1), w.critChance, w.critMult);
          this.enemyMgr.applyDamage(e, dmg, tier, 'slash');
          this.comboCount = Math.min(220, this.comboCount + 1);
          this.comboTimer = 5.0;
          this.vfx.spawnSparks(e.root.position.clone().add(new THREE.Vector3(0, 1.1, 0)), this.character.palette.energy, 10, 9);
          this.cameraCtrl.addShake(0.11);
        }
      }
    }

    this.meleeStage = (this.meleeStage + 1) % 3;
  }

  castAbility(slotIdx) {
    if (this.cameraCtrl.arsenalMode) return;
    const cls = CLASSES[this.character.classId];
    const ab = cls.abilities[slotIdx];
    if (!ab || this.cooldowns[slotIdx] > 0) return;
    if (!this.player.spendEnergy(ab.cost)) return;

    this.cooldowns[slotIdx] = ab.cooldown;
    const color = this.character.palette.energy;
    const fwd = new THREE.Vector3();
    this.cameraCtrl.getForwardXZ(fwd);

    this.character.combatPose.castTimer = 0.45;
    this.character.combatPose.castType = (slotIdx === 1 || slotIdx === 2) ? 'radial' : 'thrust';

    // ---------------- KNIGHT (VALKYRION) ----------------
    if (ab.id === 'slash_dash') {
      this.character.setActiveWeaponMode('melee');
      this.player.vel.copy(fwd.clone().multiplyScalar(28));
      this.player.vel.y = 2.0;
      this.vfx.triggerTrail(0.45, color);
      this.vfx.spawnShockwave(this.player.pos, color, 4.5, 0.35);
      for (const e of this.enemyMgr.enemies) {
        if (!e.alive) continue;
        if (e.root.position.distanceTo(this.player.pos) < 11) {
          const { dmg, tier } = this._rollDamage(480, 0.48, 2.6);
          this.enemyMgr.applyDamage(e, dmg, tier, 'slash');
          this.vfx.spawnSparks(e.root.position.clone().add(new THREE.Vector3(0, 1.1, 0)), '#ffd15c', 12, 10);
        }
      }
      this.cameraCtrl.addShake(0.2);
    } else if (ab.id === 'iron_aegis') {
      this.player.overguard = 800;
      this.character.setAegis(true);
      this.vfx.spawnShockwave(this.player.pos, '#ffcf54', 7.5, 0.5);
      this.vfx.spawnNovaSphere(this.player.pos.clone().add(new THREE.Vector3(0, 1, 0)), '#ffcf54', 4.5, 0.4);
      for (const e of this.enemyMgr.enemies) {
        if (e.alive && e.root.position.distanceTo(this.player.pos) < 8) {
          this.enemyMgr.applyDamage(e, 180, 0, 'void');
        }
      }
    } else if (ab.id === 'seismic_javelins') {
      this.vfx.spawnShockwave(this.player.pos, '#ffd15c', 12, 0.55);
      for (const e of this.enemyMgr.enemies) {
        if (e.alive && e.root.position.distanceTo(this.player.pos) < 16) {
          this.vfx.spawnSlashJavelin(e.root.position, '#ffd15c', 0.85);
          const { dmg, tier } = this._rollDamage(620, 0.35, 2.4);
          this.enemyMgr.applyDamage(e, dmg, tier, 'slash');
        }
      }
      this.cameraCtrl.addShake(0.26);
    } else if (ab.id === 'exalted_blade') {
      this.exaltedTimer = ab.duration || 12;
      this.character.setExalted(true);
      this.vfx.spawnShockwave(this.player.pos, color, 8.5, 0.55);
      this.vfx.spawnNovaSphere(this.player.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), color, 5, 0.45);
    }

    // ---------------- SORCERER (AETHERION) ----------------
    else if (ab.id === 'void_lance') {
      const origin = this.player.pos.clone().add(new THREE.Vector3(0, 1.35, 0));
      const targets = this.enemyMgr.enemies.filter((e) => e.alive).sort((a, b) => a.root.position.distanceTo(origin) - b.root.position.distanceTo(origin)).slice(0, 4);
      let prev = origin;
      for (const t of targets) {
        const tp = t.root.position.clone().add(new THREE.Vector3(0, t.height * 0.65, 0));
        this.vfx.spawnLightning(prev, tp, color, 0.35);
        this.vfx.spawnSparks(tp, color, 10, 8);
        const { dmg, tier } = this._rollDamage(360, 0.42, 2.5);
        this.enemyMgr.applyDamage(t, dmg, tier, 'void');
        prev = tp;
      }
      this.cameraCtrl.addShake(0.14);
    } else if (ab.id === 'astral_blink') {
      const oldPos = this.player.pos.clone();
      this.vfx.spawnNovaSphere(oldPos.clone().add(new THREE.Vector3(0, 1, 0)), color, 5.2, 0.42);
      this.vfx.spawnShockwave(oldPos, color, 7.5, 0.45);
      for (const e of this.enemyMgr.enemies) {
        if (e.alive && e.root.position.distanceTo(oldPos) < 8) {
          this.enemyMgr.applyDamage(e, 290, 1, 'void');
        }
      }
      this.player.pos.addScaledVector(fwd, 11.5);
      this.map = this.player.map;
      this.map.resolveWallCollisions(this.player.pos, 0.45);
      this.vfx.spawnShockwave(this.player.pos, color, 3.8, 0.35);
    } else if (ab.id === 'singularity') {
      const aimOrigin = new THREE.Vector3();
      const aimDir = new THREE.Vector3();
      this.cameraCtrl.getAimRay(aimOrigin, aimDir);
      const center = this.player.pos.clone().addScaledVector(fwd, 11);
      center.y = 2.0;

      const vortex = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.9, 2),
        new THREE.MeshBasicMaterial({ color: '#0d0420' })
      );
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(2.2, 0.14, 12, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending })
      );
      const halo2 = new THREE.Mesh(
        new THREE.TorusGeometry(1.5, 0.09, 10, 32),
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending })
      );
      halo2.rotation.x = Math.PI / 2;
      vortex.add(core, halo, halo2);
      vortex.position.copy(center);
      this.vfx.scene.add(vortex);

      let tickAcc = 0;
      this.vfx.effects.push({
        type: 'singularity',
        mesh: vortex,
        life: 0,
        maxLife: ab.duration || 6,
        onTick: (dt) => {
          tickAcc += dt;
          for (const e of this.enemyMgr.enemies) {
            if (!e.alive || e.kind === 'dummy') continue;
            const d = e.root.position.distanceTo(center);
            if (d < 13) {
              const pull = center.clone().sub(e.root.position).setY(0).normalize();
              e.root.position.addScaledVector(pull, 5.2 * dt);
            }
          }
          if (tickAcc >= 0.45) {
            tickAcc = 0;
            for (const e of this.enemyMgr.enemies) {
              if (e.alive && e.root.position.distanceTo(center) < 12) {
                const { dmg, tier } = this._rollDamage(155, 0.28, 2.2);
                this.enemyMgr.applyDamage(e, dmg, tier, 'void');
              }
            }
          }
        }
      });
    } else if (ab.id === 'sol_beam') {
      this.beamTimer = ab.duration || 3.5;
      this.character.combatPose.channelBeam = true;
    }

    // ---------------- ROGUE (NYXARIS) ----------------
    else if (ab.id === 'shuriken_fan') {
      const muzzle = this.player.pos.clone().add(new THREE.Vector3(0, 1.35, 0));
      const targets = this.enemyMgr.enemies.filter((e) => e.alive);
      for (let i = 0; i < 5; i++) {
        const spread = (i - 2) * 0.16;
        const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread).normalize();
        const k = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.18, 0),
          new THREE.MeshBasicMaterial({ color })
        );
        k.scale.set(0.35, 0.35, 2.2);
        const grp = new THREE.Group();
        grp.position.copy(muzzle);
        grp.lookAt(muzzle.clone().add(dir));
        grp.add(k);
        const homing = targets.length > 0 ? targets[i % targets.length] : null;
        this.vfx.addProjectile({
          mesh: grp,
          vel: dir.multiplyScalar(38),
          damage: 195,
          critChance: 0.45,
          critMult: 2.6,
          pierce: false,
          hitIds: new Set(),
          life: 1.6,
          color,
          radius: 0.85,
          homingTarget: homing,
          bleed: 65
        });
      }
    } else if (ab.id === 'smoke_shadow') {
      this.cloakTimer = ab.duration || 10;
      this.character.setCloak(true);
      this.vfx.spawnNovaSphere(this.player.pos.clone().add(new THREE.Vector3(0, 1, 0)), color, 4.2, 0.5);
    } else if (ab.id === 'shadow_step') {
      const target = this.enemyMgr.getNearestEnemy(this.player.pos, 32);
      if (target) {
        this.vfx.spawnShadowClone(this.player.pos, this.player.yaw, color);
        const behind = target.root.position.clone().add(new THREE.Vector3(0, 0, -1.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), target.root.rotation.y));
        this.player.pos.copy(behind);
        this.player.pos.y = this.player.map.getGroundHeight(behind.x, behind.z, behind.y);
        const { dmg, tier } = this._rollDamage(760, 0.95, 3.0);
        this.enemyMgr.applyDamage(target, dmg, tier, 'slash');
        this.vfx.spawnSparks(target.root.position.clone().add(new THREE.Vector3(0, 1.1, 0)), '#ff345e', 18, 12);
        this.cameraCtrl.addShake(0.22);
      }
    } else if (ab.id === 'blade_storm') {
      const victims = this.enemyMgr.enemies.filter((e) => e.alive && e.root.position.distanceTo(this.player.pos) < 22).slice(0, 6);
      this.vfx.spawnShockwave(this.player.pos, '#ff345e', 10, 0.55);
      for (let i = 0; i < victims.length; i++) {
        const v = victims[i];
        setTimeout(() => {
          if (!v.alive) return;
          this.vfx.spawnShadowClone(v.root.position.clone().add(new THREE.Vector3(0.9, 0, 0.9)), Math.random() * 6.28, color);
          this.vfx.spawnLightning(v.root.position.clone().add(new THREE.Vector3(-1.4, 2, -1)), v.root.position.clone().add(new THREE.Vector3(1.4, 0.3, 1)), color, 0.25);
          const { dmg, tier } = this._rollDamage(580, 0.65, 2.9);
          this.enemyMgr.applyDamage(v, dmg, tier, 'true');
          v.bleedTimer = 4.0;
          v.bleedDmg = 95;
        }, i * 110);
      }
    }
  }

  update(dt) {
    for (let i = 0; i < 4; i++) {
      if (this.cooldowns[i] > 0) this.cooldowns[i] = Math.max(0, this.cooldowns[i] - dt);
    }
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.meleeCooldown > 0) this.meleeCooldown -= dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }

    if (this.exaltedTimer > 0) {
      this.exaltedTimer -= dt;
      if (this.exaltedTimer <= 0) this.character.setExalted(false);
    }
    if (this.cloakTimer > 0) {
      this.cloakTimer -= dt;
      if (this.cloakTimer <= 0) this.character.setCloak(false);
    }

    // Continuous Sol Cataclysm Beam
    if (this.beamTimer > 0) {
      this.beamTimer -= dt;
      const origin = this.player.pos.clone().add(new THREE.Vector3(0, 1.45, 0));
      const rayO = new THREE.Vector3();
      const rayD = new THREE.Vector3();
      this.cameraCtrl.getAimRay(rayO, rayD);
      const target = rayO.clone().addScaledVector(rayD, 45);
      this.vfx.setBeam(true, origin, target, this.character.palette.energy);
      this.cameraCtrl.addShake(0.06);

      if (Math.random() < dt * 14) {
        for (const e of this.enemyMgr.enemies) {
          if (!e.alive) continue;
          const ep = e.root.position.clone().add(new THREE.Vector3(0, e.height * 0.55, 0));
          const toE = ep.clone().sub(origin);
          const proj = toE.dot(rayD);
          if (proj > 0 && proj < 44) {
            const closest = origin.clone().addScaledVector(rayD, proj);
            if (closest.distanceTo(ep) < 1.65) {
              const { dmg, tier } = this._rollDamage(145, 0.45, 2.5);
              this.enemyMgr.applyDamage(e, dmg, tier, 'void', ep);
              this.vfx.spawnSparks(ep, this.character.palette.energy, 4, 8);
            }
          }
        }
      }
      if (this.beamTimer <= 0) {
        this.vfx.setBeam(false);
        this.character.combatPose.channelBeam = false;
      }
    }

    // Firing & Bow charge
    if (this.mouseDown && !this.cameraCtrl.arsenalMode) {
      const w = WEAPONS.ranged[this.character.rangedId];
      if (w.id === 'nataruk_bow') {
        this.bowCharge = Math.min(1.0, this.bowCharge + dt / w.chargeTime);
        this.character.combatPose.bowCharge = this.bowCharge;
      } else if (this.fireCooldown <= 0) {
        this._fireRanged();
      }
    } else if (!this.cameraCtrl.ads && this.character.combatPose.aimWeight > 0) {
      this.character.combatPose.aimWeight = Math.max(0, this.character.combatPose.aimWeight - dt * 2.5);
    }

    // Update sword trail segment
    if (this.vfx.trailActiveTimer > 0) {
      const base = new THREE.Vector3();
      const tip = new THREE.Vector3();
      this.character.getBladeWorldSegment(base, tip);
      this.vfx.pushTrailSegment(base, tip);
    }

    // Update player projectiles
    for (let i = this.vfx.projectiles.length - 1; i >= 0; i--) {
      const p = this.vfx.projectiles[i];
      p.life -= dt;
      if (p.homingTarget && p.homingTarget.alive) {
        const dest = p.homingTarget.root.position.clone().add(new THREE.Vector3(0, p.homingTarget.height * 0.6, 0));
        const desired = dest.sub(p.mesh.position).normalize().multiplyScalar(p.vel.length());
        p.vel.lerp(desired, Math.min(1, dt * 8.5));
        p.mesh.lookAt(p.mesh.position.clone().add(p.vel));
      }
      p.mesh.position.addScaledVector(p.vel, dt);

      let remove = p.life <= 0;
      for (const e of this.enemyMgr.enemies) {
        if (!e.alive || p.hitIds.has(e.id)) continue;
        const ep = e.root.position.clone().add(new THREE.Vector3(0, e.height * 0.55, 0));
        if (p.mesh.position.distanceTo(ep) <= p.radius + e.radius) {
          p.hitIds.add(e.id);
          const { dmg, tier } = this._rollDamage(p.damage, p.critChance, p.critMult);
          this.enemyMgr.applyDamage(e, dmg, tier, 'void', p.mesh.position);
          if (p.bleed) {
            e.bleedTimer = 4.0;
            e.bleedDmg = p.bleed;
          }
          this.vfx.spawnSparks(p.mesh.position, p.color, 7, 8);
          if (!p.pierce) {
            remove = true;
            break;
          }
        }
      }
      if (remove) {
        this.vfx.scene.remove(p.mesh);
        this.vfx.projectiles.splice(i, 1);
      }
    }
  }
}

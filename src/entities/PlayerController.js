import * as THREE from 'three';
import { CLASSES } from '../data/catalog.js';

export class PlayerController {
  constructor(character, cameraCtrl, map, vfx) {
    this.character = character;
    this.cameraCtrl = cameraCtrl;
    this.map = map;
    this.vfx = vfx;

    this.pos = new THREE.Vector3(0, 0.24, 20);
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI;
    this.grounded = true;
    this.doubleJumpReady = true;
    this.isSliding = false;
    this.isBulletJumping = false;
    this.isSprinting = false;
    this.aimGlideTimer = 0;

    // Vitality stats
    this.shields = 480;
    this.maxShields = 480;
    this.health = 650;
    this.maxHealth = 650;
    this.overguard = 0;
    this.energy = 225;
    this.maxEnergy = 225;
    this.infiniteEnergy = false;
    this.shieldRegenDelay = 0;

    this.keys = {};
    this._bindKeys();
    this.syncClassStats('knight');
  }

  _bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (e.code === 'Space' && !this.cameraCtrl.arsenalMode) {
        this.handleJump();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
  }

  syncClassStats(classId) {
    const cls = CLASSES[classId];
    if (!cls) return;
    this.maxShields = cls.stats.shields;
    this.shields = this.maxShields;
    this.maxHealth = cls.stats.health;
    this.health = this.maxHealth;
    this.maxEnergy = cls.stats.energy;
    this.energy = this.maxEnergy;
    this.overguard = 0;
  }

  takeDamage(dmg) {
    this.shieldRegenDelay = 3.0;
    if (this.overguard > 0) {
      const take = Math.min(this.overguard, dmg);
      this.overguard -= take;
      dmg -= take;
      if (this.overguard <= 0) this.character.setAegis(false);
    }
    if (dmg > 0 && this.shields > 0) {
      const take = Math.min(this.shields, dmg);
      this.shields -= take;
      dmg -= take;
    }
    if (dmg > 0) {
      this.health = Math.max(1, this.health - dmg);
    }
    this.cameraCtrl.addShake(0.14);
  }

  spendEnergy(cost) {
    if (this.infiniteEnergy) return true;
    if (this.energy < cost) return false;
    this.energy -= cost;
    return true;
  }

  handleJump() {
    const crouchHeld = this.keys.ControlLeft || this.keys.KeyC;
    if (crouchHeld && (this.grounded || this.doubleJumpReady)) {
      // Warframe BULLET JUMP toward camera look direction!
      const dir = new THREE.Vector3();
      this.cameraCtrl.getAimRay(new THREE.Vector3(), dir);
      dir.y = Math.max(0.35, dir.y + 0.35);
      dir.normalize();
      this.vel.copy(dir.multiplyScalar(22.5));
      this.grounded = false;
      this.doubleJumpReady = true;
      this.isBulletJumping = true;
      this.character.combatPose.bulletJumpTimer = 0.55;
      this.vfx.spawnShockwave(this.pos, this.character.palette.energy, 4.2, 0.38);
      this.vfx.spawnSparks(this.pos.clone().add(new THREE.Vector3(0, 0.4, 0)), this.character.palette.energy, 14, 9);
      this.cameraCtrl.addShake(0.12);
      return;
    }

    if (this.grounded) {
      this.vel.y = 11.4;
      this.grounded = false;
      this.doubleJumpReady = true;
      this.vfx.spawnShockwave(this.pos, this.character.palette.energy, 2.1, 0.25);
    } else if (this.doubleJumpReady) {
      this.vel.y = 11.8;
      this.doubleJumpReady = false;
      this.character.combatPose.bulletJumpTimer = 0.36;
      this.vfx.spawnShockwave(this.pos, this.character.palette.energy, 2.8, 0.28);
    }
  }

  update(dt, elapsed) {
    // Passive regen
    if (this.shieldRegenDelay > 0) this.shieldRegenDelay -= dt;
    else this.shields = Math.min(this.maxShields, this.shields + 85 * dt);
    this.energy = Math.min(this.maxEnergy, this.energy + (this.infiniteEnergy ? 200 : 10) * dt);

    if (this.cameraCtrl.arsenalMode) {
      this.vel.set(0, 0, 0);
      this.character.root.position.copy(this.pos);
      this.character.root.rotation.y = Math.PI * 0.08;
      this.character.update(dt, elapsed, this.vel, true, 0);
      return 0;
    }

    // Movement input relative to camera yaw
    const fwd = new THREE.Vector3();
    this.cameraCtrl.getForwardXZ(fwd);
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const input = new THREE.Vector3();
    if (this.keys.KeyW) input.add(fwd);
    if (this.keys.KeyS) input.sub(fwd);
    if (this.keys.KeyD) input.add(right);
    if (this.keys.KeyA) input.sub(right);

    const hasInput = input.lengthSq() > 0.001;
    if (hasInput) input.normalize();

    this.isSprinting = this.keys.ShiftLeft || this.keys.ShiftRight;
    this.isSliding = (this.keys.ControlLeft || this.keys.KeyC) && this.grounded && hasInput;

    const clsSprint = CLASSES[this.character.classId].stats.sprint || 1;
    const targetSpeed = (this.isSliding ? 14.5 : (this.isSprinting ? 11.4 : 7.6)) * clsSprint;

    if (this.grounded) {
      this.isBulletJumping = false;
      const accel = this.isSliding ? 4.5 : 14.0;
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, input.x * targetSpeed, Math.min(1, dt * accel));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, input.z * targetSpeed, Math.min(1, dt * accel));
      if (this.isSliding && Math.random() < dt * 16) {
        this.vfx.spawnSparks(this.pos, this.character.palette.energy, 1, 4);
      }
    } else if (hasInput) {
      // Crisp air steering
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, input.x * targetSpeed, Math.min(1, dt * 3.8));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, input.z * targetSpeed, Math.min(1, dt * 3.8));
    }

    // Aim Glide (Right-Click in mid-air reduces gravity!)
    const gliding = this.cameraCtrl.ads && !this.grounded && this.vel.y < 1.5;
    const grav = gliding ? 5.2 : 27.5;
    this.vel.y -= grav * dt;

    // Integrate & resolve map collisions
    this.pos.addScaledVector(this.vel, dt);
    this.map.resolveWallCollisions(this.pos, 0.45);

    // Jump pads check
    const padBoost = this.map.checkJumpPads(this.pos);
    if (padBoost > 0 && this.vel.y < padBoost * 0.7) {
      this.vel.y = padBoost;
      this.grounded = false;
      this.doubleJumpReady = true;
      this.vfx.spawnShockwave(this.pos, '#2ce8ff', 4.5, 0.4);
      this.cameraCtrl.addShake(0.15);
    }

    // Ground height check
    const groundY = this.map.getGroundHeight(this.pos.x, this.pos.z, this.pos.y);
    if (this.pos.y <= groundY) {
      if (!this.grounded && this.character.combatPose.slamActive) {
        this.character.combatPose.slamActive = false;
        this.vfx.spawnShockwave(new THREE.Vector3(this.pos.x, groundY, this.pos.z), this.character.palette.energy, 9.5, 0.52);
        this.vfx.spawnSparks(this.pos, this.character.palette.energy, 22, 13);
        this.cameraCtrl.addShake(0.32);
        if (this.onSlamLand) this.onSlamLand(this.pos);
      }
      this.pos.y = groundY;
      this.vel.y = 0;
      this.grounded = true;
      this.doubleJumpReady = true;
    } else {
      this.grounded = false;
    }

    // Smooth character facing (aim-aligned when shooting/ADS/melee, else movement direction)
    const camYaw = this.cameraCtrl.yaw + Math.PI;
    let targetYaw = this.yaw;
    if (this.cameraCtrl.ads || this.character.combatPose.aimWeight > 0.25 || this.character.combatPose.channelBeam) {
      targetYaw = camYaw;
    } else if (hasInput) {
      targetYaw = Math.atan2(input.x, input.z);
    }
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * 13);

    this.character.combatPose.slideWeight = THREE.MathUtils.lerp(
      this.character.combatPose.slideWeight,
      this.isSliding ? 1 : 0,
      Math.min(1, dt * 12)
    );
    this.character.combatPose.aimPitch = this.cameraCtrl.pitch;

    this.character.root.position.copy(this.pos);
    this.character.root.rotation.y = this.yaw;

    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    const speedRatio = Math.min(1.2, hSpeed / 11.0);
    this.character.update(dt, elapsed, this.vel, this.grounded, speedRatio);
    return speedRatio;
  }
}

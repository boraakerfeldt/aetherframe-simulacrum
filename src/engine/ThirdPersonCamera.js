import * as THREE from 'three';

export class ThirdPersonCamera {
  constructor(camera) {
    this.camera = camera;
    this.yaw = Math.PI; // Facing -Z downrange from Arsenal pad
    this.pitch = 0.16;
    this.shoulderSide = 1; // 1 = right shoulder, -1 = left shoulder
    this.arsenalMode = false;
    this.arsenalOrbitYaw = 0.35;
    this.arsenalOrbitPitch = 0.12;
    this.arsenalDist = 3.55;

    this.currentPos = new THREE.Vector3(0, 3, 25);
    this.currentLook = new THREE.Vector3(0, 1.5, 18);
    this.shake = 0;
    this.targetFov = 58;
    this.ads = false;
  }

  rotate(dx, dy) {
    if (this.arsenalMode) {
      this.arsenalOrbitYaw -= dx * 0.008;
      this.arsenalOrbitPitch = Math.max(-0.22, Math.min(0.65, this.arsenalOrbitPitch + dy * 0.005));
    } else {
      const sens = this.ads ? 0.0018 : 0.0028;
      this.yaw -= dx * sens;
      this.pitch = Math.max(-0.85, Math.min(1.05, this.pitch + dy * sens));
    }
  }

  toggleShoulder() {
    this.shoulderSide *= -1;
  }

  addShake(amount) {
    this.shake = Math.min(0.65, this.shake + amount);
  }

  getForwardXZ(out) {
    out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    return out;
  }

  getAimRay(outOrigin, outDir) {
    outOrigin.copy(this.camera.position);
    outDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
  }

  update(dt, playerPos, playerSpeedRatio, isBulletJumping) {
    if (this.arsenalMode) {
      const focus = new THREE.Vector3(playerPos.x + 0.55, playerPos.y + 1.18, playerPos.z);
      const cx = playerPos.x + Math.sin(this.arsenalOrbitYaw) * this.arsenalDist * Math.cos(this.arsenalOrbitPitch);
      const cy = playerPos.y + 1.25 + Math.sin(this.arsenalOrbitPitch) * this.arsenalDist;
      const cz = playerPos.z + Math.cos(this.arsenalOrbitYaw) * this.arsenalDist * Math.cos(this.arsenalOrbitPitch);
      this.currentPos.lerp(new THREE.Vector3(cx, cy, cz), Math.min(1, dt * 8));
      this.currentLook.lerp(focus, Math.min(1, dt * 10));
      this.targetFov = 46;
    } else {
      const dist = this.ads ? 2.55 : (4.35 + playerSpeedRatio * 0.65);
      const rightOffset = (this.ads ? 0.92 : 0.85) * this.shoulderSide;
      const heightOffset = this.ads ? 1.56 : 1.72;

      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const cosP = Math.cos(this.pitch);
      const sinP = Math.sin(this.pitch);

      const back = new THREE.Vector3(sinY * cosP, sinP, cosY * cosP);
      const right = new THREE.Vector3(cosY, 0, -sinY);

      const anchor = new THREE.Vector3(
        playerPos.x + right.x * rightOffset,
        playerPos.y + heightOffset,
        playerPos.z + right.z * rightOffset
      );

      const desiredPos = anchor.clone().addScaledVector(back, dist);
      // Keep camera above floor
      desiredPos.y = Math.max(0.45, desiredPos.y);

      const desiredLook = anchor.clone().addScaledVector(back, -16);

      const smooth = Math.min(1, dt * 14);
      this.currentPos.lerp(desiredPos, smooth);
      this.currentLook.lerp(desiredLook, smooth);

      this.targetFov = this.ads ? 44 : (isBulletJumping ? 72 : 58 + playerSpeedRatio * 8);
    }

    // Apply micro camera shake
    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;
    this.shake = Math.max(0, this.shake - dt * 2.8);

    this.camera.position.set(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z);
    this.camera.lookAt(this.currentLook);

    if (Math.abs(this.camera.fov - this.targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, Math.min(1, dt * 9));
      this.camera.updateProjectionMatrix();
    }
  }
}

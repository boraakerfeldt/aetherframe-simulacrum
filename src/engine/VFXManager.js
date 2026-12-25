import * as THREE from 'three';

/**
 * GPU-friendly VFX manager: sword ribbon trails, expanding shockwaves, sparks, beams, lightning arcs, floating particles
 */
export class VFXManager {
  constructor(scene) {
    this.scene = scene;
    this.effects = [];
    this.projectiles = [];
    this.trails = [];

    // Reusable geometries
    this.sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.28);
    this.ringGeo = new THREE.RingGeometry(0.65, 1.0, 48);
    this.sphereGeo = new THREE.IcosahedronGeometry(0.5, 2);

    // Sword ribbon trail buffer
    this.trailSamples = 14;
    this.trailHistory = [];
    const trailVerts = new Float32Array(this.trailSamples * 2 * 3);
    const trailIdx = [];
    for (let i = 0; i < this.trailSamples - 1; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      trailIdx.push(a, b, c, b, d, c);
    }
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailVerts, 3));
    trailGeo.setIndex(trailIdx);
    this.trailMat = new THREE.MeshBasicMaterial({
      color: '#2ce8ff',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.trailMesh = new THREE.Mesh(trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.visible = false;
    this.scene.add(this.trailMesh);
    this.trailActiveTimer = 0;

    // Continuous Sol Cataclysm Beam mesh
    this.beamGroup = new THREE.Group();
    this.beamCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.22, 1, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.beamOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.62, 1, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: '#b066ff', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.beamCore.rotation.x = Math.PI / 2;
    this.beamOuter.rotation.x = Math.PI / 2;
    this.beamGroup.add(this.beamOuter, this.beamCore);
    this.beamGroup.visible = false;
    this.scene.add(this.beamGroup);
  }

  triggerTrail(duration = 0.32, color = '#2ce8ff') {
    this.trailMat.color.set(color);
    this.trailActiveTimer = duration;
    this.trailHistory.length = 0;
  }

  pushTrailSegment(base, tip) {
    if (this.trailActiveTimer <= 0) {
      this.trailMesh.visible = false;
      return;
    }
    this.trailHistory.unshift({ b: base.clone(), t: tip.clone() });
    if (this.trailHistory.length > this.trailSamples) this.trailHistory.pop();
    if (this.trailHistory.length < 2) return;

    const pos = this.trailMesh.geometry.attributes.position;
    for (let i = 0; i < this.trailSamples; i++) {
      const sample = this.trailHistory[Math.min(i, this.trailHistory.length - 1)];
      pos.setXYZ(i * 2, sample.b.x, sample.b.y, sample.b.z);
      pos.setXYZ(i * 2 + 1, sample.t.x, sample.t.y, sample.t.z);
    }
    pos.needsUpdate = true;
    this.trailMat.opacity = Math.min(0.8, this.trailActiveTimer * 3.0);
    this.trailMesh.visible = true;
  }

  spawnSparks(pos, color = '#2ce8ff', count = 12, speed = 10) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat.clone());
      m.position.copy(pos);
      const dir = new THREE.Vector3(
        (Math.random() - 0.5) * 2,
        Math.random() * 1.4,
        (Math.random() - 0.5) * 2
      ).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      m.lookAt(pos.clone().add(dir));
      this.scene.add(m);
      this.effects.push({
        type: 'spark',
        mesh: m,
        vel: dir,
        life: 0,
        maxLife: 0.25 + Math.random() * 0.25
      });
    }
  }

  spawnShockwave(pos, color = '#2ce8ff', maxRadius = 7, duration = 0.45) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(this.ringGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.12, pos.z);
    ring.scale.setScalar(0.35);
    this.scene.add(ring);
    this.effects.push({
      type: 'ring',
      mesh: ring,
      maxRadius,
      life: 0,
      maxLife: duration
    });
  }

  spawnNovaSphere(pos, color = '#b066ff', maxScale = 4.5, duration = 0.35) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: false
    });
    const s = new THREE.Mesh(this.sphereGeo, mat);
    s.position.copy(pos);
    s.scale.setScalar(0.3);
    this.scene.add(s);
    this.effects.push({ type: 'nova', mesh: s, maxScale, life: 0, maxLife: duration });
  }

  spawnLightning(fromPos, toPos, color = '#b066ff', duration = 0.28) {
    const pts = [];
    const segs = 10;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = fromPos.clone().lerp(toPos, t);
      if (i > 0 && i < segs) {
        p.x += (Math.random() - 0.5) * 0.55;
        p.y += (Math.random() - 0.5) * 0.55;
        p.z += (Math.random() - 0.5) * 0.55;
      }
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.effects.push({ type: 'line', mesh: line, life: 0, maxLife: duration });
  }

  spawnSlashJavelin(pos, color = '#ffd15c', duration = 0.75) {
    const blade = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 3.2, 4),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    blade.position.set(pos.x, pos.y + 1.1, pos.z);
    blade.rotation.set((Math.random() - 0.5) * 0.3, Math.random() * Math.PI, Math.PI + (Math.random() - 0.5) * 0.25);
    this.scene.add(blade);
    this.effects.push({ type: 'javelin', mesh: blade, life: 0, maxLife: duration });
  }

  spawnShadowClone(pos, yaw, color = '#ff345e') {
    const clone = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 1.1, 4, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    clone.position.set(pos.x, pos.y + 0.9, pos.z);
    clone.rotation.y = yaw;
    this.scene.add(clone);
    this.effects.push({ type: 'clone', mesh: clone, life: 0, maxLife: 0.35 });
  }

  spawnOrb(pos, type = 'energy') {
    const color = type === 'energy' ? '#2ce8ff' : '#ff4055';
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 1),
      new THREE.MeshBasicMaterial({ color })
    );
    orb.position.set(pos.x, pos.y + 0.55, pos.z);
    this.scene.add(orb);
    this.effects.push({ type: 'orb', orbKind: type, mesh: orb, life: 0, maxLife: 24, baseY: pos.y + 0.55 });
  }

  setBeam(active, origin = null, target = null, color = '#b066ff') {
    this.beamGroup.visible = active;
    if (!active || !origin || !target) return;
    const dist = origin.distanceTo(target);
    this.beamOuter.material.color.set(color);
    this.beamGroup.position.copy(origin).lerp(target, 0.5);
    this.beamGroup.lookAt(target);
    this.beamGroup.scale.set(1, 1, Math.max(0.1, dist));
  }

  addProjectile(proj) {
    this.scene.add(proj.mesh);
    this.projectiles.push(proj);
  }

  update(dt, elapsed, playerPos, onCollectOrb) {
    if (this.trailActiveTimer > 0) {
      this.trailActiveTimer -= dt;
      if (this.trailActiveTimer <= 0) this.trailMesh.visible = false;
    }

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.life += dt;
      const t = e.life / e.maxLife;

      if (e.type === 'orb') {
        e.mesh.rotation.y += dt * 3;
        e.mesh.position.y = e.baseY + Math.sin(elapsed * 4 + i) * 0.14;
        if (playerPos) {
          const dist = e.mesh.position.distanceTo(new THREE.Vector3(playerPos.x, playerPos.y + 1, playerPos.z));
          if (dist < 4.5) {
            e.mesh.position.lerp(new THREE.Vector3(playerPos.x, playerPos.y + 1, playerPos.z), dt * 9);
          }
          if (dist < 1.25) {
            if (onCollectOrb) onCollectOrb(e.orbKind);
            this.scene.remove(e.mesh);
            this.effects.splice(i, 1);
            continue;
          }
        }
      } else if (e.type === 'spark') {
        e.vel.y -= 18 * dt;
        e.mesh.position.addScaledVector(e.vel, dt);
        e.mesh.material.opacity = 1 - t;
      } else if (e.type === 'ring') {
        const s = 0.35 + t * e.maxRadius;
        e.mesh.scale.setScalar(s);
        e.mesh.material.opacity = (1 - t) * 0.9;
      } else if (e.type === 'nova') {
        const s = 0.3 + Math.pow(t, 0.5) * e.maxScale;
        e.mesh.scale.setScalar(s);
        e.mesh.material.opacity = (1 - t) * 0.72;
      } else if (e.type === 'javelin') {
        e.mesh.position.y += dt * (t < 0.25 ? 6 : 0.4);
        e.mesh.material.opacity = 1 - Math.pow(t, 1.5);
      } else if (e.type === 'clone' || e.type === 'line') {
        e.mesh.material.opacity = 1 - t;
      } else if (e.type === 'singularity') {
        e.mesh.rotation.y += dt * 4.5;
        e.mesh.rotation.z += dt * 2.2;
        e.mesh.scale.setScalar(1 + Math.sin(elapsed * 8) * 0.08);
        if (e.onTick) e.onTick(dt);
      }

      if (e.life >= e.maxLife) {
        this.scene.remove(e.mesh);
        if (e.mesh.geometry && e.mesh.geometry !== this.sparkGeo && e.mesh.geometry !== this.ringGeo && e.mesh.geometry !== this.sphereGeo) {
          e.mesh.geometry.dispose();
        }
        this.effects.splice(i, 1);
      }
    }
  }
}

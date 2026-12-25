import './style.css';
import * as THREE from 'three';
import { CLASSES, PALETTES } from './data/catalog.js';
import { RendererSetup } from './engine/RendererSetup.js';
import { AssetManager } from './engine/AssetManager.js';
import { SimulacrumMap } from './engine/SimulacrumMap.js';
import { VFXManager } from './engine/VFXManager.js';
import { ThirdPersonCamera } from './engine/ThirdPersonCamera.js';
import { ExoCharacter } from './entities/ExoCharacter.js';
import { EnemyManager } from './entities/EnemyManager.js';
import { PlayerController } from './entities/PlayerController.js';
import { CombatSystem } from './combat/CombatSystem.js';
import { HUDAndArsenal } from './ui/HUDAndArsenal.js';

async function bootstrap() {
  const loaderBar = document.querySelector('#loader-bar');
  const loaderStatus = document.querySelector('#loader-status');
  const loaderScreen = document.querySelector('#loading-screen');

  const canvas = document.querySelector('#game-canvas');
  const rendererSetup = new RendererSetup(canvas);
  const assets = new AssetManager();

  await assets.preloadAll((ratio, file) => {
    loaderBar.style.width = `${Math.round(ratio * 100)}%`;
    loaderStatus.textContent = `Loading 3D asset: ${file}`;
  });

  const vfx = new VFXManager(rendererSetup.scene);
  const map = new SimulacrumMap(rendererSetup.scene, assets);
  const cameraCtrl = new ThirdPersonCamera(rendererSetup.camera);
  const character = new ExoCharacter(assets, rendererSetup.scene);
  const player = new PlayerController(character, cameraCtrl, map, vfx);

  let hud = null;
  const enemyMgr = new EnemyManager(
    rendererSetup.scene,
    assets,
    vfx,
    map,
    (pos, amt, tier, el) => hud?.recordDamage(pos, amt, tier, el, rendererSetup.camera),
    (dmg) => player.takeDamage(dmg)
  );
  const combat = new CombatSystem(character, player, cameraCtrl, enemyMgr, vfx);

  const toggleArsenal = (force) => {
    const next = force !== undefined ? force : !cameraCtrl.arsenalMode;
    cameraCtrl.arsenalMode = next;
    if (next) {
      if (document.pointerLockElement) document.exitPointerLock();
      // Gently return player to Arsenal dais for showcase lighting if desired? Keep current spot & orbit cleanly!
    }
    hud.setArsenalOpen(next, getState());
  };

  const applyPalette = (pal) => {
    character.applyPalette(pal);
    rendererSetup.setAccentColor(pal.energy);
    map.setAccentColor(pal.energy);
  };

  const selectClass = (classId) => {
    const cls = CLASSES[classId];
    if (!cls) return;
    character.applyLoadout({
      classId,
      armorId: cls.defaultArmor,
      rangedId: cls.defaultRanged,
      meleeId: cls.defaultMelee,
      palette: { ...PALETTES[cls.defaultPalette] }
    });
    player.syncClassStats(classId);
    combat.cooldowns = [0, 0, 0, 0];
    combat.exaltedTimer = 0;
    combat.cloakTimer = 0;
    combat.beamTimer = 0;
    character.setExalted(false);
    character.setCloak(false);
    character.setAegis(false);
    vfx.setBeam(false);
    applyPalette(PALETTES[cls.defaultPalette]);
    hud.renderAbilities(classId);
    vfx.spawnShockwave(player.pos, PALETTES[cls.defaultPalette].energy, 5.5, 0.45);
  };

  const getState = () => ({
    classId: character.classId,
    armorId: character.armorId,
    rangedId: character.rangedId,
    meleeId: character.meleeId,
    palette: character.palette,
    slotVisibility: character.slotVisibility,
    pauseAI: enemyMgr.pauseAI,
    infiniteEnergy: player.infiniteEnergy,
    quality: rendererSetup.quality
  });

  hud = new HUDAndArsenal(document.querySelector('#ui-root'), {
    getState,
    toggleArsenal,
    selectClass,
    selectArmor: (armorId) => character.applyLoadout({ armorId }),
    toggleArmorSlot: (slot) => {
      character.slotVisibility[slot] = !character.slotVisibility[slot];
      character.applyLoadout({});
    },
    applyPalette,
    selectRanged: (rangedId) => {
      character.applyLoadout({ rangedId });
      character.setActiveWeaponMode('ranged');
    },
    selectMelee: (meleeId) => {
      character.applyLoadout({ meleeId });
      character.setActiveWeaponMode('melee');
    },
    spawnWave: () => enemyMgr.spawnWave(3, 2),
    spawnCustom: (t, d) => enemyMgr.spawnWave(t, d),
    clearEnemies: () => enemyMgr.clearWaveEnemies(),
    togglePauseAI: () => { enemyMgr.pauseAI = !enemyMgr.pauseAI; },
    toggleInfEnergy: () => { player.infiniteEnergy = !player.infiniteEnergy; },
    setQuality: (q) => {
      rendererSetup.setQuality(q);
      map.setReflectorVisible(q === 'ultra');
    },
    toggleShoulder: () => cameraCtrl.toggleShoulder(),
    castAbility: (idx) => combat.castAbility(idx)
  });

  // Initialize default Knight UI
  hud.renderAbilities('knight');
  applyPalette(PALETTES.orokin_royal);

  // Input handlers
  let dragging = false;
  let lastX = 0, lastY = 0;

  canvas.addEventListener('mousedown', (e) => {
    if (cameraCtrl.arsenalMode) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      return;
    }
    if (e.button === 0) {
      if (document.pointerLockElement !== canvas) {
        canvas.requestPointerLock?.();
      }
      combat.setMouseDown(true);
    } else if (e.button === 2) {
      cameraCtrl.ads = true;
      character.combatPose.aimWeight = 1;
    }
  });
  window.addEventListener('mouseup', (e) => {
    dragging = false;
    if (e.button === 0) combat.setMouseDown(false);
    if (e.button === 2) cameraCtrl.ads = false;
  });
  window.addEventListener('mousemove', (e) => {
    if (cameraCtrl.arsenalMode && dragging) {
      cameraCtrl.rotate(e.clientX - lastX, e.clientY - lastY);
      lastX = e.clientX;
      lastY = e.clientY;
    } else if (document.pointerLockElement === canvas && !cameraCtrl.arsenalMode) {
      cameraCtrl.rotate(e.movementX, e.movementY);
    }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Tab') {
      e.preventDefault();
      toggleArsenal();
      return;
    }
    if (e.code === 'KeyH') cameraCtrl.toggleShoulder();
    if (e.code === 'KeyG') enemyMgr.spawnWave(3, 2);
    if (e.code === 'KeyE') combat.triggerMelee();
    if (e.code === 'Digit1') combat.castAbility(0);
    if (e.code === 'Digit2') combat.castAbility(1);
    if (e.code === 'Digit3') combat.castAbility(2);
    if (e.code === 'Digit4') combat.castAbility(3);
  });

  // Expose debug handle for automated verification & modding
  window.__AETHERFRAME__ = {
    getState,
    selectClass,
    selectArmor: (id) => character.applyLoadout({ armorId: id }),
    selectRanged: (id) => { character.applyLoadout({ rangedId: id }); character.setActiveWeaponMode('ranged'); },
    selectMelee: (id) => { character.applyLoadout({ meleeId: id }); character.setActiveWeaponMode('melee'); },
    toggleArsenal,
    spawnWave: () => enemyMgr.spawnWave(3, 2),
    castAbility: (i) => combat.castAbility(i),
    triggerMelee: () => combat.triggerMelee(),
    applyPalette
  };

  // Fade out loading screen
  loaderScreen.classList.add('hidden');

  // Main Game Loop
  const clock = new THREE.Clock();
  let fpsSmooth = 60;
  let elapsed = 0;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    elapsed += dt;
    if (dt > 0.0001) fpsSmooth = THREE.MathUtils.lerp(fpsSmooth, 1 / dt, 0.08);

    map.update(dt, elapsed);
    const speedRatio = player.update(dt, elapsed);
    cameraCtrl.update(dt, player.pos, speedRatio, player.isBulletJumping);
    combat.update(dt);
    enemyMgr.update(dt, elapsed, player.pos, combat.cloakTimer > 0);
    vfx.update(dt, elapsed, player.pos, (orbKind) => {
      if (orbKind === 'energy') player.energy = Math.min(player.maxEnergy, player.energy + 35);
      else player.health = Math.min(player.maxHealth, player.health + 90);
    });

    rendererSetup.updateShadowFollow(player.pos);
    rendererSetup.render();
    hud.update(fpsSmooth, player, character, combat, enemyMgr, rendererSetup.camera);
  }

  animate();
}

bootstrap().catch((err) => {
  console.error(err);
  const st = document.querySelector('#loader-status');
  if (st) st.textContent = `Error: ${err.message}`;
});

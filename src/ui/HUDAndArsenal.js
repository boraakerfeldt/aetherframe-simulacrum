import * as THREE from 'three';
import { CLASSES, ARMOR_SETS, WEAPONS, PALETTES } from '../data/catalog.js';

export class HUDAndArsenal {
  constructor(rootEl, callbacks) {
    this.rootEl = rootEl;
    this.cb = callbacks;
    this.activeTab = 'class';
    this.arsenalOpen = false;
    this.dpsSamples = [];
    this.maxHit = 0;

    this._renderSkeleton();
    this._bindEvents();
  }

  _renderSkeleton() {
    this.rootEl.innerHTML = `
      <div id="world-overlays"></div>

      <div id="crosshair">
        <div class="arc"></div>
        <div class="dot"></div>
      </div>
      <div id="bow-charge-wrap">
        <div id="bow-sweetspot"></div>
        <div id="bow-charge-fill"></div>
      </div>

      <div id="hud-top-left">
        <div class="telemetry-box">
          <div class="tel-item"><span>FPS</span><strong id="tel-fps">60</strong></div>
          <div class="tel-item dps"><span>LIVE DPS</span><strong id="tel-dps">0</strong></div>
          <div class="tel-item"><span>MAX HIT</span><strong id="tel-max">0</strong></div>
          <div class="tel-item"><span>ENEMIES</span><strong id="tel-enemies">0</strong></div>
        </div>
        <div class="quick-pills interactive">
          <button class="pill-btn" id="btn-arsenal">[TAB] ARSENAL</button>
          <button class="pill-btn" id="btn-spawn">[G] SPAWN WAVE</button>
          <button class="pill-btn" id="btn-cls-knight">KNIGHT</button>
          <button class="pill-btn" id="btn-cls-sorcerer">SORCERER</button>
          <button class="pill-btn" id="btn-cls-rogue">ROGUE</button>
          <button class="pill-btn" id="btn-shoulder">[H] CAM</button>
        </div>
      </div>

      <div id="hud-top-right">
        <div class="frame-title-row">
          <span id="hud-frame-name">VALKYRION</span>
          <span class="rank-badge">RANK 30</span>
        </div>
        <div class="vital-bar-wrap" id="og-wrap" style="display:none"><div class="vital-fill" id="bar-overguard"></div></div>
        <div class="vital-bar-wrap"><div class="vital-fill" id="bar-shield"></div></div>
        <div class="vital-bar-wrap"><div class="vital-fill" id="bar-health"></div></div>
        <div class="vital-nums">
          <span class="v-og" id="num-og" style="display:none">0</span>
          <span class="v-sh" id="num-sh">480</span>
          <span class="v-hp" id="num-hp">650</span>
        </div>
      </div>

      <div id="hud-bottom-right">
        <div class="weapon-row">
          <span id="hud-weapon-name">SOMA PRIME</span>
          <span id="hud-melee-combo">1.0x</span>
        </div>
        <div class="abilities-row interactive" id="abilities-row"></div>
        <div id="energy-label">ENERGY <span id="num-en">225</span> / <span id="num-en-max">225</span></div>
        <div class="energy-bar-wrap"><div class="vital-fill" id="bar-energy"></div></div>
      </div>

      <div id="hud-controls-hint">
        <b>WASD</b> Move &nbsp;|&nbsp; <b>SHIFT</b> Sprint &nbsp;|&nbsp; <b>SPACE</b> Jump/Double &nbsp;|&nbsp; <b>CTRL+SPACE</b> Bullet Jump<br/>
        <b>LMB</b> Shoot/Draw &nbsp;|&nbsp; <b>RMB</b> Aim/Glide &nbsp;|&nbsp; <b>E</b> Melee/Slam &nbsp;|&nbsp; <b>1–4</b> Abilities &nbsp;|&nbsp; <b>Click</b> Lock Mouse
      </div>

      <aside id="arsenal-panel">
        <div class="arsenal-header">
          <h2>ARSENAL</h2>
          <button class="pill-btn" id="btn-close-arsenal">DEPLOY [TAB]</button>
        </div>
        <div class="arsenal-tabs">
          <button class="atab active" data-tab="class">Class</button>
          <button class="atab" data-tab="armor">Armor</button>
          <button class="atab" data-tab="colors">Colors</button>
          <button class="atab" data-tab="weapons">Weapons</button>
          <button class="atab" data-tab="sim">Arena</button>
        </div>
        <div class="arsenal-body" id="arsenal-body"></div>
        <div class="arsenal-hint">Drag 3D viewport to rotate character &bull; Press TAB to return to combat</div>
      </aside>
    `;

    this.el = {
      worldOverlays: this.rootEl.querySelector('#world-overlays'),
      crosshair: this.rootEl.querySelector('#crosshair'),
      bowWrap: this.rootEl.querySelector('#bow-charge-wrap'),
      bowFill: this.rootEl.querySelector('#bow-charge-fill'),
      fps: this.rootEl.querySelector('#tel-fps'),
      dps: this.rootEl.querySelector('#tel-dps'),
      max: this.rootEl.querySelector('#tel-max'),
      enemies: this.rootEl.querySelector('#tel-enemies'),
      frameName: this.rootEl.querySelector('#hud-frame-name'),
      ogWrap: this.rootEl.querySelector('#og-wrap'),
      barOg: this.rootEl.querySelector('#bar-overguard'),
      barSh: this.rootEl.querySelector('#bar-shield'),
      barHp: this.rootEl.querySelector('#bar-health'),
      barEn: this.rootEl.querySelector('#bar-energy'),
      numOg: this.rootEl.querySelector('#num-og'),
      numSh: this.rootEl.querySelector('#num-sh'),
      numHp: this.rootEl.querySelector('#num-hp'),
      numEn: this.rootEl.querySelector('#num-en'),
      numEnMax: this.rootEl.querySelector('#num-en-max'),
      weaponName: this.rootEl.querySelector('#hud-weapon-name'),
      combo: this.rootEl.querySelector('#hud-melee-combo'),
      abilitiesRow: this.rootEl.querySelector('#abilities-row'),
      arsenalPanel: this.rootEl.querySelector('#arsenal-panel'),
      arsenalBody: this.rootEl.querySelector('#arsenal-body')
    };

    this.enemyBarPool = new Map();
  }

  _bindEvents() {
    this.rootEl.querySelector('#btn-arsenal').onclick = () => this.cb.toggleArsenal();
    this.rootEl.querySelector('#btn-close-arsenal').onclick = () => this.cb.toggleArsenal(false);
    this.rootEl.querySelector('#btn-spawn').onclick = () => this.cb.spawnWave();
    this.rootEl.querySelector('#btn-shoulder').onclick = () => this.cb.toggleShoulder();
    this.rootEl.querySelector('#btn-cls-knight').onclick = () => this.cb.selectClass('knight');
    this.rootEl.querySelector('#btn-cls-sorcerer').onclick = () => this.cb.selectClass('sorcerer');
    this.rootEl.querySelector('#btn-cls-rogue').onclick = () => this.cb.selectClass('rogue');

    this.rootEl.querySelectorAll('.atab').forEach((btn) => {
      btn.onclick = () => {
        this.activeTab = btn.dataset.tab;
        this.rootEl.querySelectorAll('.atab').forEach((b) => b.classList.toggle('active', b === btn));
        this.renderArsenalContent(this.cb.getState());
      };
    });
  }

  setArsenalOpen(open, state) {
    this.arsenalOpen = open;
    this.el.arsenalPanel.classList.toggle('open', open);
    this.el.crosshair.style.display = open ? 'none' : 'block';
    if (open) {
      this.renderArsenalContent(state);
    }
  }

  renderAbilities(classId) {
    const cls = CLASSES[classId];
    this.el.frameName.textContent = cls.name;
    this.el.abilitiesRow.innerHTML = cls.abilities.map((ab, idx) => `
      <div class="ab-slot" data-slot="${idx}" title="${ab.desc}">
        <span class="ab-key">${ab.key}</span>
        <span class="ab-name">${ab.name}</span>
        <span class="ab-cost">${ab.cost} EN</span>
        <div class="ab-cd-overlay" id="ab-cd-${idx}"></div>
      </div>
    `).join('');
    this.el.abilitiesRow.querySelectorAll('.ab-slot').forEach((el) => {
      el.onclick = () => this.cb.castAbility(Number(el.dataset.slot));
    });
    this.rootEl.querySelector('#btn-cls-knight').classList.toggle('active', classId === 'knight');
    this.rootEl.querySelector('#btn-cls-sorcerer').classList.toggle('active', classId === 'sorcerer');
    this.rootEl.querySelector('#btn-cls-rogue').classList.toggle('active', classId === 'rogue');
  }

  renderArsenalContent(state) {
    const body = this.el.arsenalBody;
    if (this.activeTab === 'class') {
      body.innerHTML = Object.values(CLASSES).map((c) => `
        <div class="card-item ${state.classId === c.id ? 'selected' : ''}" data-class="${c.id}">
          <div class="card-title"><span>${c.name}</span><span class="card-badge">${c.title}</span></div>
          <div class="card-desc">${c.lore}</div>
          <div class="stat-grid">
            <div>SHIELD ${c.stats.shields}</div>
            <div>HP ${c.stats.health}</div>
            <div>ARMOR ${c.stats.armor}</div>
            <div>ENERGY ${c.stats.energy}</div>
            <div>SPRINT ${c.stats.sprint}</div>
            <div>${c.archetype.toUpperCase()}</div>
          </div>
          <div class="card-desc" style="margin-top:6px;color:#b9d4ff">
            ${c.abilities.map((a) => `<b>[${a.key}]</b> ${a.name}`).join(' &bull; ')}
          </div>
        </div>
      `).join('');
      body.querySelectorAll('[data-class]').forEach((el) => {
        el.onclick = () => {
          this.cb.selectClass(el.dataset.class);
          this.renderArsenalContent(this.cb.getState());
        };
      });
    } else if (this.activeTab === 'armor') {
      body.innerHTML = `
        <div class="section-label">Armor Sets (Real 3D GLB)</div>
        ${Object.values(ARMOR_SETS).map((a) => `
          <div class="card-item ${state.armorId === a.id ? 'selected' : ''}" data-armor="${a.id}">
            <div class="card-title"><span>${a.name}</span><span class="card-badge">${a.url ? '3D GLB' : 'BASE'}</span></div>
            <div class="card-desc">${a.desc}</div>
          </div>
        `).join('')}
        <div class="section-label">Individual Slot Toggles</div>
        <div class="toggle-row">
          ${['pauldrons', 'chest', 'limbs', 'syandana'].map((slot) => `
            <button class="pill-btn ${state.slotVisibility[slot] ? 'active' : ''}" data-slot-toggle="${slot}">
              ${slot.toUpperCase()}: ${state.slotVisibility[slot] ? 'ON' : 'OFF'}
            </button>
          `).join('')}
        </div>
      `;
      body.querySelectorAll('[data-armor]').forEach((el) => {
        el.onclick = () => {
          this.cb.selectArmor(el.dataset.armor);
          this.renderArsenalContent(this.cb.getState());
        };
      });
      body.querySelectorAll('[data-slot-toggle]').forEach((el) => {
        el.onclick = () => {
          this.cb.toggleArmorSlot(el.dataset.slotToggle);
          this.renderArsenalContent(this.cb.getState());
        };
      });
    } else if (this.activeTab === 'colors') {
      const p = state.palette;
      body.innerHTML = `
        <div class="section-label">Quick FashionFrame Presets</div>
        <div class="swatch-grid">
          ${Object.entries(PALETTES).map(([id, pal]) => `
            <button class="swatch-btn" data-pal="${id}">
              <span>${pal.name}</span>
              <span class="swatch-dots">
                <i style="background:${pal.primary}"></i>
                <i style="background:${pal.secondary}"></i>
                <i style="background:${pal.metallic}"></i>
                <i style="background:${pal.energy}"></i>
              </span>
            </button>
          `).join('')}
        </div>
        <div class="section-label">Custom 5-Channel Tint</div>
        ${[
          ['primary', 'Primary Carapace'],
          ['secondary', 'Secondary Undersuit'],
          ['tertiary', 'Tertiary Trim'],
          ['metallic', 'Metallic Accents'],
          ['energy', 'Energy & VFX Glow']
        ].map(([k, label]) => `
          <div class="color-row">
            <span>${label}</span>
            <input type="color" data-col="${k}" value="${p[k]}" />
          </div>
        `).join('')}
      `;
      body.querySelectorAll('[data-pal]').forEach((el) => {
        el.onclick = () => {
          this.cb.applyPalette(PALETTES[el.dataset.pal]);
          this.renderArsenalContent(this.cb.getState());
        };
      });
      body.querySelectorAll('[data-col]').forEach((inp) => {
        inp.oninput = () => {
          const next = { ...this.cb.getState().palette, [inp.dataset.col]: inp.value };
          this.cb.applyPalette(next);
        };
      });
    } else if (this.activeTab === 'weapons') {
      body.innerHTML = `
        <div class="section-label">Primary Ranged Weapon</div>
        ${Object.values(WEAPONS.ranged).map((w) => `
          <div class="card-item ${state.rangedId === w.id ? 'selected' : ''}" data-ranged="${w.id}">
            <div class="card-title"><span>${w.name}</span><span class="card-badge">${w.type}</span></div>
            <div class="card-desc">${w.desc}</div>
            <div class="stat-grid">
              <div>DMG ${w.damage}</div>
              <div>CRIT ${Math.round(w.critChance * 100)}%</div>
              <div>MULT ${w.critMult}x</div>
            </div>
          </div>
        `).join('')}
        <div class="section-label">Melee Weapon</div>
        ${Object.values(WEAPONS.melee).map((w) => `
          <div class="card-item ${state.meleeId === w.id ? 'selected' : ''}" data-melee="${w.id}">
            <div class="card-title"><span>${w.name}</span><span class="card-badge">${w.type}</span></div>
            <div class="card-desc">${w.desc}</div>
            <div class="stat-grid">
              <div>DMG ${w.damage}</div>
              <div>CRIT ${Math.round(w.critChance * 100)}%</div>
              <div>REACH ${w.range}m</div>
            </div>
          </div>
        `).join('')}
      `;
      body.querySelectorAll('[data-ranged]').forEach((el) => {
        el.onclick = () => {
          this.cb.selectRanged(el.dataset.ranged);
          this.renderArsenalContent(this.cb.getState());
        };
      });
      body.querySelectorAll('[data-melee]').forEach((el) => {
        el.onclick = () => {
          this.cb.selectMelee(el.dataset.melee);
          this.renderArsenalContent(this.cb.getState());
        };
      });
    } else if (this.activeTab === 'sim') {
      body.innerHTML = `
        <div class="section-label">Simulacrum Enemy Spawner</div>
        <div class="toggle-row">
          <button class="pill-btn" id="sim-spawn-t">Spawn 3 Troopers</button>
          <button class="pill-btn" id="sim-spawn-d">Spawn 3 Drones</button>
          <button class="pill-btn" id="sim-clear">Clear Wave</button>
        </div>
        <div class="section-label">Sandbox Controls</div>
        <div class="toggle-row">
          <button class="pill-btn ${state.pauseAI ? 'active' : ''}" id="sim-pause-ai">Pause AI: ${state.pauseAI ? 'ON' : 'OFF'}</button>
          <button class="pill-btn ${state.infiniteEnergy ? 'active' : ''}" id="sim-inf-en">Infinite Energy: ${state.infiniteEnergy ? 'ON' : 'OFF'}</button>
        </div>
        <div class="section-label">Graphics Preset</div>
        <div class="toggle-row">
          <button class="pill-btn ${state.quality === 'ultra' ? 'active' : ''}" id="sim-q-ultra">Ultra (IBL + Bloom + Reflections)</button>
          <button class="pill-btn ${state.quality === 'perf' ? 'active' : ''}" id="sim-q-perf">Performance</button>
        </div>
      `;
      body.querySelector('#sim-spawn-t').onclick = () => this.cb.spawnCustom(3, 0);
      body.querySelector('#sim-spawn-d').onclick = () => this.cb.spawnCustom(0, 3);
      body.querySelector('#sim-clear').onclick = () => this.cb.clearEnemies();
      body.querySelector('#sim-pause-ai').onclick = () => { this.cb.togglePauseAI(); this.renderArsenalContent(this.cb.getState()); };
      body.querySelector('#sim-inf-en').onclick = () => { this.cb.toggleInfEnergy(); this.renderArsenalContent(this.cb.getState()); };
      body.querySelector('#sim-q-ultra').onclick = () => { this.cb.setQuality('ultra'); this.renderArsenalContent(this.cb.getState()); };
      body.querySelector('#sim-q-perf').onclick = () => { this.cb.setQuality('perf'); this.renderArsenalContent(this.cb.getState()); };
    }
  }

  recordDamage(worldPos, amount, critTier, element, camera) {
    const now = performance.now();
    this.dpsSamples.push({ t: now, amt: amount });
    if (amount > this.maxHit) this.maxHit = amount;

    const proj = worldPos.clone().project(camera);
    if (proj.z > 1) return;
    const x = (proj.x * 0.5 + 0.5) * window.innerWidth + (Math.random() - 0.5) * 28;
    const y = (-proj.y * 0.5 + 0.5) * window.innerHeight + (Math.random() - 0.5) * 20;

    const div = document.createElement('div');
    const clampedTier = Math.min(3, critTier);
    const bangs = '!'.repeat(clampedTier);
    div.className = `dmg-num ${element === 'shield' ? 'shield' : 'tier' + clampedTier}`;
    div.style.left = `${x}px`;
    div.style.top = `${y}px`;
    div.textContent = `${amount}${bangs}`;
    this.el.worldOverlays.appendChild(div);
    setTimeout(() => div.remove(), 860);
  }

  update(fps, player, character, combat, enemyMgr, camera) {
    this.el.fps.textContent = Math.round(fps);
    this.el.enemies.textContent = enemyMgr.getActiveWaveCount();

    const now = performance.now();
    while (this.dpsSamples.length && now - this.dpsSamples[0].t > 3000) {
      this.dpsSamples.shift();
    }
    const total = this.dpsSamples.reduce((s, d) => s + d.amt, 0);
    this.el.dps.textContent = Math.round(total / 3).toLocaleString();
    this.el.max.textContent = this.maxHit.toLocaleString();

    // Vitals
    if (player.overguard > 0) {
      this.el.ogWrap.style.display = 'block';
      this.el.numOg.style.display = 'inline';
      this.el.barOg.style.width = `${Math.min(100, (player.overguard / 800) * 100)}%`;
      this.el.numOg.textContent = Math.round(player.overguard);
    } else {
      this.el.ogWrap.style.display = 'none';
      this.el.numOg.style.display = 'none';
    }
    this.el.barSh.style.width = `${Math.max(0, (player.shields / player.maxShields) * 100)}%`;
    this.el.barHp.style.width = `${Math.max(0, (player.health / player.maxHealth) * 100)}%`;
    this.el.barEn.style.width = `${Math.max(0, (player.energy / player.maxEnergy) * 100)}%`;
    this.el.numSh.textContent = Math.round(player.shields);
    this.el.numHp.textContent = Math.round(player.health);
    this.el.numEn.textContent = Math.round(player.energy);
    this.el.numEnMax.textContent = Math.round(player.maxEnergy);

    // Weapon & Combo
    const wName = character.activeWeaponMode === 'melee'
      ? WEAPONS.melee[character.meleeId].name
      : WEAPONS.ranged[character.rangedId].name;
    this.el.weaponName.textContent = wName.toUpperCase();
    const comboMult = 1 + Math.min(11, Math.floor(combat.comboCount / 5)) * 0.25;
    this.el.combo.textContent = `${comboMult.toFixed(1)}x`;

    // Nataruk charge gauge
    if (character.rangedId === 'nataruk_bow' && combat.bowCharge > 0.02 && !this.arsenalOpen) {
      this.el.bowWrap.style.display = 'block';
      this.el.bowFill.style.width = `${combat.bowCharge * 100}%`;
      this.el.bowFill.style.background = (combat.bowCharge >= 0.7 && combat.bowCharge <= 0.96) ? '#ff294e' : '#2ce8ff';
    } else {
      this.el.bowWrap.style.display = 'none';
    }

    // Ability cooldown overlays
    for (let i = 0; i < 4; i++) {
      const cdEl = this.rootEl.querySelector(`#ab-cd-${i}`);
      if (!cdEl) continue;
      const cd = combat.cooldowns[i];
      if (cd > 0.05) {
        cdEl.style.display = 'flex';
        cdEl.textContent = cd.toFixed(1);
      } else {
        cdEl.style.display = 'none';
      }
    }

    // World-space floating enemy Shield/HP bars
    const activeIds = new Set();
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const e of enemyMgr.enemies) {
      if (!e.alive) continue;
      activeIds.add(e.id);
      let bar = this.enemyBarPool.get(e.id);
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'enemy-bar';
        bar.innerHTML = `<div class="enemy-bar-name">${e.name}</div><div class="enemy-sh-bg"><div class="enemy-sh-fill"></div></div><div class="enemy-hp-bg"><div class="enemy-hp-fill"></div></div>`;
        this.el.worldOverlays.appendChild(bar);
        this.enemyBarPool.set(e.id, bar);
      }
      const topPos = e.root.position.clone();
      topPos.y += e.height + 0.35;
      const proj = topPos.project(camera);
      if (proj.z > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05 || this.arsenalOpen) {
        bar.style.display = 'none';
      } else {
        bar.style.display = 'block';
        bar.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        bar.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
        bar.querySelector('.enemy-sh-fill').style.width = e.maxShield > 0 ? `${(e.shield / e.maxShield) * 100}%` : '0%';
        bar.querySelector('.enemy-hp-fill').style.width = `${Math.max(0, (e.hp / e.maxHp) * 100)}%`;
      }
    }
    for (const [id, bar] of this.enemyBarPool.entries()) {
      if (!activeIds.has(id)) {
        bar.remove();
        this.enemyBarPool.delete(id);
      }
    }
  }
}

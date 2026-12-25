# AETHERFRAME — Simulacrum

Warframe-inspired 3D third-person action-RPG template built with **Vite + Three.js**, featuring rigged skeletal `.glb` characters, procedural sculpted PBR `.glb` armor & weapons, HDR IBL lighting, ACES Filmic post-processing, selective bloom, planar floor reflections, and an interactive Orokin Simulacrum Training Grounds.

## Live Demo
- GitHub Pages: https://boraakerfeldt.github.io/aetherframe-simulacrum/

## Features
- **3 Unique 3D Classes (17 glTF 2.0 `.glb` Assets):**
  - **VALKYRION (Aegis Knight)** — Paladin crest helm, reactor chestplate, tassets, cape (`Slash Dash`, `Iron Aegis`, `Seismic Javelins`, `Exalted Blade`)
  - **AETHERION (Void Sorcerer)** — Crescent-horned archon crown, floating rune collar, back halo sigil, arcane streamers (`Void Chain Lance`, `Astral Blink`, `Gravity Singularity`, `Sol Cataclysm Beam`)
  - **NYXARIS (Phantom Rogue)** — Stealth cowl, cyber-oni antennae, tri-optic visor, bandolier, katar fins, twin scarf (`Plasma Shuriken`, `Smoke Shadow`, `Shadow Step`, `Blade Storm`)
- **4 Modular 3D Armor Sets:** Orokin Prime, Umbra Eclipse, Astral Archon, Vanguard Dreadnought (with individual slot toggles & 5-channel *FashionFrame* color tinting)
- **6 3D Weapons:**
  - Ranged: `Soma Prime`, `Nataruk` (chargeable sweet-spot bow), `Arca Catalyst`
  - Melee: `Galatine Prime`, `Aether Scourge`, `Fang Umbra` (dual-wield)
- **Simulacrum Training Grounds:** Reflective obsidian & gold arena floor, parkour ledges, jump pads, 3 regenerating DPS target dummies, rolling DPS meter, and AI enemy waves (`Corrupted Exo-Troopers` & `Void Sentinel Drones`).

## Controls
- `WASD` Move | `Shift` Sprint | `Space` Jump / Double Jump | `Ctrl` Slide | `Ctrl + Space` **Bullet Jump**
- `LMB` Fire / Draw Bow | `RMB` Aim & Mid-Air **Aim Glide** | `E` Melee Combo & Aerial **Ground Slam**
- `1` `2` `3` `4` Abilities | `TAB` **3D Arsenal** | `G` Spawn Enemy Wave | `H` Swap Camera Shoulder

## Local Setup
```bash
npm install
npm run dev
```

Rebuild 3D `.glb` assets from procedural sculptor scripts:
```bash
npm run fetch-base
npm run assets
```

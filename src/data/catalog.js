export const CLASSES = {
  knight: {
    id: 'knight',
    name: 'VALKYRION',
    title: 'Aegis Knight',
    archetype: 'Knight',
    kitUrl: './models/classes/knight_kit.glb',
    lore: 'Forged in Orokin star-foundries. Balanced melee juggernaut wielding radiant hard-light steel and an exalted plasma blade.',
    defaultArmor: 'orokin_prime',
    defaultRanged: 'soma_prime',
    defaultMelee: 'galatine_prime',
    defaultPalette: 'orokin_royal',
    physique: {
      scale: [1.06, 1.03, 1.05],
      shoulderWidth: 1.09,
      chestScale: 1.08,
      syandanaType: 'cape',
      hoverOffset: 0
    },
    stats: {
      shields: 480,
      health: 650,
      armor: 450,
      energy: 225,
      sprint: 1.05
    },
    abilities: [
      { key: '1', id: 'slash_dash', name: 'Slash Dash', cost: 25, cooldown: 1.4, desc: 'Lunge at blinding speed, cleaving every target in your path.' },
      { key: '2', id: 'iron_aegis', name: 'Iron Aegis', cost: 40, cooldown: 5.0, desc: 'Grant +800 Gold Overguard with orbiting hex shields & knockback.' },
      { key: '3', id: 'seismic_javelins', name: 'Seismic Javelins', cost: 60, cooldown: 6.5, desc: 'Summon radial golden blades piercing nearby enemies.' },
      { key: '4', id: 'exalted_blade', name: 'Exalted Blade', cost: 75, cooldown: 12.0, duration: 12, desc: 'Ignite a radiant blade aura launching energy waves on every swing.' }
    ]
  },
  sorcerer: {
    id: 'sorcerer',
    name: 'AETHERION',
    title: 'Void Sorcerer',
    archetype: 'Sorcerer',
    kitUrl: './models/classes/sorcerer_kit.glb',
    lore: 'Harnesses raw astral singularities and coronal plasma streams. Floating above the battlefield with lethal area control.',
    defaultArmor: 'astral_archon',
    defaultRanged: 'arca_catalyst',
    defaultMelee: 'scourge_staff',
    defaultPalette: 'void_astral',
    physique: {
      scale: [0.95, 1.07, 0.96],
      shoulderWidth: 0.97,
      chestScale: 0.96,
      syandanaType: 'streamers',
      hoverOffset: 0.08
    },
    stats: {
      shields: 620,
      health: 420,
      armor: 210,
      energy: 360,
      sprint: 1.12
    },
    abilities: [
      { key: '1', id: 'void_lance', name: 'Void Chain Lance', cost: 25, cooldown: 1.2, desc: 'Arcing astral lightning chaining across up to 4 targets.' },
      { key: '2', id: 'astral_blink', name: 'Astral Blink', cost: 35, cooldown: 2.8, desc: 'Warp forward leaving a detonating void rift nova.' },
      { key: '3', id: 'singularity', name: 'Gravity Singularity', cost: 65, cooldown: 8.0, duration: 6, desc: 'Spawn a dark-matter vortex pulling foes in for crushing DoT.' },
      { key: '4', id: 'sol_beam', name: 'Sol Cataclysm Beam', cost: 70, cooldown: 9.0, duration: 3.5, desc: 'Channel a massive HDR plasma laser beam scorching everything aimed at.' }
    ]
  },
  rogue: {
    id: 'rogue',
    name: 'NYXARIS',
    title: 'Phantom Rogue',
    archetype: 'Rogue',
    kitUrl: './models/classes/rogue_kit.glb',
    lore: 'Ghost of the inner sanctum. Strikes from refracting shadow cloaks with critical twin blades and surgical teleports.',
    defaultArmor: 'umbra_eclipse',
    defaultRanged: 'nataruk_bow',
    defaultMelee: 'fang_umbra',
    defaultPalette: 'umbra_crimson',
    physique: {
      scale: [0.92, 0.99, 0.94],
      shoulderWidth: 0.95,
      chestScale: 0.94,
      syandanaType: 'scarf',
      hoverOffset: 0
    },
    stats: {
      shields: 380,
      health: 480,
      armor: 260,
      energy: 270,
      sprint: 1.28
    },
    abilities: [
      { key: '1', id: 'shuriken_fan', name: 'Plasma Shuriken', cost: 20, cooldown: 0.9, desc: 'Hurl 5 homing plasma kunai causing heavy slash bleeds.' },
      { key: '2', id: 'smoke_shadow', name: 'Smoke Shadow', cost: 35, cooldown: 6.0, duration: 10, desc: 'Refractive cloak boosting crit tier +100% for 10 seconds.' },
      { key: '3', id: 'shadow_step', name: 'Shadow Step', cost: 30, cooldown: 2.2, desc: 'Teleport behind the nearest enemy for an instant crit backstab.' },
      { key: '4', id: 'blade_storm', name: 'Blade Storm', cost: 75, cooldown: 10.0, desc: 'Release holographic clones to dash-slash across nearby targets.' }
    ]
  }
};

export const ARMOR_SETS = {
  none: {
    id: 'none',
    name: 'Base Class Frame',
    url: null,
    desc: 'Pure silhouette kit with no additional pauldrons or attachments.'
  },
  orokin_prime: {
    id: 'orokin_prime',
    name: 'Orokin Prime Set',
    url: './models/armor/armor_orokin_prime.glb',
    desc: 'Swept gilded wing-pauldrons, filigree chest crest & spine halo.'
  },
  umbra_eclipse: {
    id: 'umbra_eclipse',
    name: 'Umbra Eclipse Set',
    url: './models/armor/armor_umbra_eclipse.glb',
    desc: 'Jagged obsidian razor-plates, abyssal ribs & twin dark-wings.'
  },
  astral_archon: {
    id: 'astral_archon',
    name: 'Astral Archon Set',
    url: './models/armor/armor_astral_archon.glb',
    desc: 'Floating void crystals, hex matrix chest & celestial triad.'
  },
  vanguard_dreadnought: {
    id: 'vanguard_dreadnought',
    name: 'Vanguard Dreadnought',
    url: './models/armor/armor_vanguard_dreadnought.glb',
    desc: 'Heavy gothic paladin pauldrons, tilt shields & dual jet-mantle.'
  }
};

export const WEAPONS = {
  ranged: {
    soma_prime: {
      id: 'soma_prime',
      name: 'Soma Prime',
      type: 'Pulse Rifle',
      url: './models/weapons/weapon_soma_prime.glb',
      hand: 'RightHand',
      damage: 44,
      critChance: 0.34,
      critMult: 2.6,
      fireRate: 11.5,
      projectileSpeed: 92,
      spread: 0.014,
      mag: 120,
      desc: 'Spooling rapid-fire rifle with iconic curved crescent magazine.'
    },
    nataruk_bow: {
      id: 'nataruk_bow',
      name: 'Nataruk',
      type: 'Void Longbow',
      url: './models/weapons/weapon_nataruk_bow.glb',
      hand: 'LeftHand',
      damage: 290,
      critChance: 0.55,
      critMult: 3.0,
      chargeTime: 1.05,
      projectileSpeed: 110,
      spread: 0.002,
      mag: 1,
      desc: 'Hold Left-Click. Release inside 70–95% sweet spot for Perfect Red Crit!'
    },
    arca_catalyst: {
      id: 'arca_catalyst',
      name: 'Arca Catalyst',
      type: 'Wave Cannon',
      url: './models/weapons/weapon_arca_catalyst.glb',
      hand: 'RightHand',
      damage: 165,
      critChance: 0.30,
      critMult: 2.2,
      fireRate: 2.1,
      projectileSpeed: 54,
      spread: 0.008,
      mag: 12,
      pierce: true,
      desc: 'Fires wide expanding arcane energy waves piercing all targets.'
    }
  },
  melee: {
    galatine_prime: {
      id: 'galatine_prime',
      name: 'Galatine Prime',
      type: 'Exalted Greatsword',
      url: './models/weapons/weapon_galatine_prime.glb',
      dual: false,
      damage: 185,
      range: 4.3,
      speed: 1.0,
      critChance: 0.32,
      critMult: 2.4,
      tipOffset: 1.5,
      desc: 'Colossal twin-fullered heavy blade built for sweeping cleaves.'
    },
    scourge_staff: {
      id: 'scourge_staff',
      name: 'Aether Scourge',
      type: 'Arcane Polearm',
      url: './models/weapons/weapon_scourge_staff.glb',
      dual: false,
      damage: 145,
      range: 4.7,
      speed: 1.2,
      critChance: 0.36,
      critMult: 2.5,
      tipOffset: 1.2,
      desc: 'Twisted void-crystal halberd with sweeping wide-reach spins.'
    },
    fang_umbra: {
      id: 'fang_umbra',
      name: 'Fang Umbra',
      type: 'Twin Daggers',
      url: './models/weapons/weapon_fang_umbra.glb',
      dual: true,
      damage: 112,
      range: 3.1,
      speed: 1.75,
      critChance: 0.44,
      critMult: 2.8,
      tipOffset: 0.62,
      desc: 'Blistering dual-wield plasma blades with surgical crit rate.'
    }
  }
};

export const PALETTES = {
  orokin_royal: {
    name: 'Orokin Ivory',
    primary: '#ebeef5',
    secondary: '#1c2130',
    tertiary: '#38415a',
    metallic: '#e8bd5e',
    energy: '#2ce8ff'
  },
  umbra_crimson: {
    name: 'Umbra Eclipse',
    primary: '#1b1f29',
    secondary: '#0d0f15',
    tertiary: '#34222c',
    metallic: '#d89b44',
    energy: '#ff345e'
  },
  void_astral: {
    name: 'Astral Void',
    primary: '#262140',
    secondary: '#131026',
    tertiary: '#4c3e82',
    metallic: '#d8c37c',
    energy: '#b066ff'
  },
  emerald_warden: {
    name: 'Sylvan Prime',
    primary: '#dde6dc',
    secondary: '#182b24',
    tertiary: '#2a4c3e',
    metallic: '#e5be68',
    energy: '#38ff9c'
  },
  sol_sovereign: {
    name: 'Solar Archon',
    primary: '#f4efe6',
    secondary: '#2e1a14',
    tertiary: '#5c2d1f',
    metallic: '#ffbe4d',
    energy: '#ff6e24'
  }
};

export const ARENA_ASSETS = {
  baseRig: './models/characters/exoframe_base.glb',
  pillar: './models/arena/simulacrum_pillar.glb',
  arsenalPad: './models/arena/arsenal_pad.glb',
  drone: './models/arena/sentinel_drone.glb'
};

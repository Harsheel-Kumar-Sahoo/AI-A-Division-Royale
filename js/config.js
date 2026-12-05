// config.js - ALL balance numbers and tunables live here in one editable CONFIG object.
// Imports: nothing. Exports: CONFIG (named).

export const CONFIG = {
  title: 'AI-A DIVISION ROYALE',
  version: '1.1.0',
  storagePrefix: 'schoolBrawl.v1.', // kept so existing settings and scores survive the rename

  debug: { hitboxes: false }, // true = draw hurtboxes (green) and attack hitboxes (red) in the arena

  view: { width: 1280, height: 720, maxDpr: 2 },
  loop: { step: 1 / 60, maxFrameTime: 0.25, maxSteps: 5 },

  theme: {
    font: '"Comic Sans MS","Chalkboard SE","Comic Neue","Marker Felt",system-ui,sans-serif',
    yellow: '#ffd93d',
    ink: '#2b1b0e',
    paper: '#f7f1dc',
    board: ['#24493a', '#10241d'],
  },

  arena: { floorY: 620, gravity: 2400, boundsLeft: 40, boundsRight: 1240 },

  // ---- Sprites: every fighter gets a procedurally generated sprite sheet (built on demand, cached).
  // All frames are packed into a grid: `cols` columns, rows as needed. Face photo is baked into the head.
  // Memory per fighter ~ (cols*frameW*sheetScale) * (rows*frameH*sheetScale) * 4 bytes.
  // sheetScale 1 = ~3 MB per fighter. Raise to 1.5 for sharper sprites on big screens (2.25x memory).
  sprite: {
    frameW: 128,
    frameH: 184,
    sheetScale: 1,
    cols: 6,
    outline: 4,
    groundPad: 8,        // empty pixels below the feet inside each frame
    shoeHeight: 5,
    tagOffset: 178,      // name tag height above the feet (logical px at scale 1)
    pantsColor: '#2d3a5a',
    shoeColor: '#f4f4f4',
    skinDefault: '#f1c27d',
    dims: { legs: [26, 26], arms: [21, 20], neck: 20, headRadius: 30 },
    build: {
      bruiser:   { torsoW: 44, torsoH: 50, limb: 14, leg: 16 },
      speedster: { torsoW: 30, torsoH: 48, limb: 10, leg: 12 },
      thrower:   { torsoW: 36, torsoH: 50, limb: 12, leg: 14 },
      prefect:   { torsoW: 40, torsoH: 52, limb: 12, leg: 14 },
    },
    // Gorilla body (used by the "gorilla" transformation). Bigger frames because the arms are long.
    gorilla: {
      frameW: 192, frameH: 196,
      build: { torsoW: 62, torsoH: 58, limb: 19, leg: 18 },
      legs: [24, 24], arms: [27, 29], neck: 16, hunch: 12,
      fur: '#4a3a34', hand: '#2f2522', chest: '#8b7468', foot: '#2f2522',
    },
    animations: {
      idle:    { frames: 4, fps: 6,  loop: true },
      walk:    { frames: 6, fps: 11, loop: true },
      jump:    { frames: 2, fps: 6,  loop: false },
      punch:   { frames: 4, fps: 18, loop: false },
      kick:    { frames: 4, fps: 16, loop: false },
      throw:   { frames: 4, fps: 14, loop: false },
      block:   { frames: 1, fps: 1,  loop: true },
      hurt:    { frames: 2, fps: 10, loop: false },
      special: { frames: 5, fps: 12, loop: false },
      ko:      { frames: 4, fps: 8,  loop: false },
    },
  },

  // The roster is fixed by the game owner in data/roster.json (no in-game editing).
  roster: {
    min: 2, max: 24,
    file: 'data/roster.json',
    facesDir: 'data/faces/',
    faceSize: 128,
    nameMax: 14, catchphraseMax: 40,
    defaultColor: '#3498db',
  },
  classOptions: ['bruiser', 'speedster', 'thrower', 'prefect'],

  // attackCooldown doubles as attack speed: swing durations are scaled by attackCooldown / 0.4.
  // defense is a damage multiplier (0.7 = takes 70% damage).
  // special.type picks the special's behaviour (see systems/combat.js):
  //   slam  = ground slam around the caster       (radius)
  //   dash  = instant dash that hits all in path   (dash = distance in px)
  //   storm = books rain from the sky              (radius = half width, count, hitMul = damage per book / damage)
  //   order = shockwave + shield for the caster    (radius, shield = seconds)
  classes: {
    bruiser: {
      label: 'Bruiser', desc: 'High HP, slow, hits hard.',
      hp: 160, speed: 220, jump: 880, damage: 14, attackCooldown: 0.45, defense: 1.0, ranged: false,
      special: { type: 'slam', name: 'Detention Slam', damage: 40, radius: 260, shake: 18 },
    },
    speedster: {
      label: 'Speedster', desc: 'Low HP, very fast, quick combos.',
      hp: 100, speed: 380, jump: 960, damage: 7, attackCooldown: 0.22, defense: 1.0, ranged: false,
      special: { type: 'dash', name: 'Hallway Dash', damage: 28, dash: 560, shake: 10 },
    },
    thrower: {
      label: 'Thrower', desc: 'Medium HP, throws books, chalk and paper planes.',
      hp: 120, speed: 270, jump: 900, damage: 9, attackCooldown: 0.4, defense: 1.0, ranged: true,
      projectileDamage: 9, projectileSpeed: 620,
      special: { type: 'storm', name: 'Book Storm', damage: 32, radius: 340, count: 14, hitMul: 0.7, shake: 8 },
    },
    prefect: {
      label: 'Prefect', desc: 'Very high defense and a strong shield block.',
      hp: 180, speed: 240, jump: 880, damage: 10, attackCooldown: 0.4, defense: 0.7, ranged: false,
      blockBonus: 0.15,
      special: { type: 'order', name: 'Order In Class!', damage: 34, radius: 300, shield: 3, shake: 16 },
    },
  },

  // Transformations: a roster entry with "transform": "gorilla" turns into this form when its HP gets low.
  forms: {
    gorilla: {
      threshold: 0.3,          // transforms when HP <= 30% of max HP
      rearmAbove: 0.65,        // after turning back, it can trigger again once HP is above this fraction
      duration: 25,            // seconds in gorilla form
      healFrac: 0.35,          // heals this fraction of max HP on transforming
      scale: 1.35,             // body size multiplier
      damageMul: 1.7,
      speedMul: 1.25,
      jumpMul: 1.3,
      defMul: 0.8,             // damage taken multiplier (0.8 = 20% less)
      transformTime: 1.0,      // invulnerable roar
      blastTime: 0.5,          // when the roar shockwave goes off
      blastDamage: 14,
      blastRadius: 320,
      landDamage: 8,           // stomp when landing from a big jump
      landRadius: 170,
      aura: '#ffb347',
      special: { type: 'slam', name: 'Gorilla Pound', damage: 55, radius: 380, shake: 26 },
    },
  },

  combat: {
    hitPause: 0.06,
    hitStun: 0.35,
    invincibility: 0.6,          // after recovering from hit-stun
    blockReduction: 0.7,
    blockStaminaMax: 100,
    blockStaminaDrain: 18,       // per second while holding block
    blockStaminaRegen: 22,
    blockUnlockStamina: 30,      // after a guard break, block is locked until stamina reaches this
    guardBreakStun: 0.9,
    comboWindow: 1.0,
    comboBonusPerHit: 0.08,
    comboBonusMax: 1.0,
    maxChain: 3,                 // the 3rd hit in one stun launches the target (no infinite combos)
    bufferTime: 0.18,            // button presses are remembered this long
    specialMax: 100,
    specialGainOnHit: 8,
    specialGainOnHurt: 5,
    specialDuration: 0.6,
    specialFireTime: 0.3,
    specialReachY: 120,          // vertical reach of the special: a normal jump (about 160 px) clears it
    knockback: { light: 260, heavy: 430 },
    shake: { light: 4, heavy: 10 },
    body: { w: 52, h: 150, reach: 10, punchY: 125, punchH: 55, kickY: 105, kickH: 65 },
    lunge: { punch: 90, kick: 60, throw: 0 },
    attacks: {
      punch: { damage: 1.0, range: 70, startup: 0.06, active: 0.08, recovery: 0.16, knockback: 'light' },
      kick:  { damage: 1.5, range: 92, startup: 0.11, active: 0.09, recovery: 0.24, knockback: 'heavy' },
      throw: { damage: 1.0, range: 0,  startup: 0.14, active: 0.05, recovery: 0.26, knockback: 'light', ranged: true },
    },
    damageNumberLife: 0.8,
  },

  waves: {
    baseCount: 3, perWave: 1.5,          // enemies in wave n = floor(baseCount + n * perWave)
    maxOnScreen: 12, maxPerWave: 30,
    hpScale: 0.08, damageScale: 0.08,    // +8% per wave
    enemyHpMul: 0.6,                     // base strength of a wave enemy compared to the same class as a player
    enemyDamageMul: 0.65,
    bossEvery: 5, attackTokens: 3,
    spawnInterval: 0.8, bannerTime: 2.0,
    castSize: 8,                         // each wave draws its enemies from this many different classmates
    upgradeChoices: 3,
    wavesPerBackground: 3,               // background changes every N waves, in this order:
    backgrounds: ['classroom', 'playground', 'corridor', 'canteen', 'rooftop'],
    upgrades: {
      hp:      { label: '+HP',             amount: 25 },
      damage:  { label: '+Damage',         amount: 0.15 },
      speed:   { label: '+Speed',          amount: 0.10 },
      special: { label: '+Special charge', amount: 30, gainBonus: 0.2 },
      heal:    { label: 'Heal',            amount: 0.5 },
    },
  },

  ai: {
    attackDelay: [0.6, 1.6],     // seconds an enemy waits between attacks
    circleDistance: [160, 260],  // preferred distance while waiting for an attack token
    rangedKeepDistance: 380,
    reactRange: 150,             // enemies only try to block / dodge your attacks inside this distance
    engageTimeout: 4,            // an enemy that cannot reach you gives its token back after this long
    difficulty: {
      easy:   { dodge: 0.05, block: 0.10, damageMul: 0.8, speedMul: 0.9 },
      normal: { dodge: 0.12, block: 0.20, damageMul: 1.0, speedMul: 1.0 },
      hard:   { dodge: 0.25, block: 0.35, damageMul: 1.25, speedMul: 1.15 },
    },
  },

  // Boss fights (every `waves.bossEvery` waves). Boss HP = class HP * hpMultiplier * wave scaling.
  boss: {
    sizeScale: 1.6,
    hpMultiplier: 3.2,
    damageMul: 0.85,             // multiplies the boss's melee, charge, slam and barrage damage
    speedMul: 0.95,
    rageThreshold: 0.4,          // below this fraction of max HP the boss enrages
    rageSpeedMul: 1.35,
    rageDamageMul: 1.25,
    staggerFrac: 0.14,           // damage worth this fraction of max HP staggers the boss (it has super armor otherwise)
    staggerTime: 0.9,
    cooldown: [1.6, 2.8],        // pause between special patterns (divided by rageSpeedMul when enraged)
    meleeCooldown: [0.9, 1.7],
    meleeRange: 105,
    minionsBase: 3, minionsPerBoss: 1, // minions in boss wave k = minionsBase + (k - 1) * minionsPerBoss
    entrance: { fall: 0.8, duration: 3.6, skipAfter: 1.4, typeSpeed: 32 }, // seconds; typeSpeed = letters per second
    charge:  { windup: 0.75, speed: 760, duration: 0.7, damage: 18, recover: 0.9 },
    slam:    { windup: 0.85, radius: 420, reach: 100, damage: 22, shake: 20, recover: 0.7 },
    barrage: { windup: 0.5, count: 7, rageExtra: 3, interval: 0.15, speed: 520, damage: 10, recover: 0.7 },
    reward:  { healFraction: 0.5, upgradePicks: 2, drops: 3 },
  },

  pickups: {
    dropChance: 0.25, lifetime: 10,
    weights: { health: 40, speed: 20, damage: 20, shield: 20 },
    types: {
      health: { heal: 35 },
      speed:  { mult: 1.4, duration: 8 },
      damage: { mult: 1.5, duration: 8 },
      shield: { duration: 6 },
    },
  },

  // Duel mode: best of `rounds` (first to ceil(rounds / 2) wins), p1x / p2x = starting positions.
  duel: { rounds: 3, roundTime: 60, roundEndDelay: 2.6, introTime: 1.7, p1x: 360, p2x: 920 },
  pools: { particles: 400, projectiles: 40 },
  highScores: { max: 5 },
  audio: { master: 0.6, sfx: 0.8, music: 0.35 },

  touch: { joystickRadius: 60, deadzone: 0.18, moveThreshold: 0.3 },

  controls: {
    // Key codes use KeyboardEvent.code (layout independent).
    keys: {
      p1: {
        left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'],
        jump: ['KeyW'], block: ['KeyS'],
        punch: ['KeyJ'], kick: ['KeyK'], special: ['KeyL'],
      },
      p2: {
        left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
        jump: ['ArrowUp'], block: ['ArrowDown'],
        punch: ['Digit1', 'Numpad1'], kick: ['Digit2', 'Numpad2'], special: ['Digit3', 'Numpad3'],
      },
      menu: {
        up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
        left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
        confirm: ['Enter', 'Space', 'KeyJ'],
        back: ['Escape', 'Backspace', 'KeyK'],
        pause: ['Escape', 'KeyP'],
        tool: ['KeyT'],   // select screen: switch Player 2 between Human and Computer
        quit: ['KeyQ'],   // on pause screen
        mute: ['KeyM'],
      },
    },
    gamepad: {
      deadzone: 0.3,
      buttons: { jump: 0, special: 1, punch: 2, kick: 3, block: [4, 5, 6, 7], confirm: 0, back: 1, pause: 9 },
    },
  },

  defaults: {
    // bossMode: 'random' = a random classmate each boss wave; 'specific' = always settings.bossId (a roster id)
    // duelCpu: null = automatic (computer opponent on touch devices), true / false = remembered choice
    settings: {
      sound: true, music: true, difficulty: 'normal',
      bossMode: 'random', bossId: null, lastFighter: null, duelCpu: null,
    },
  },
};
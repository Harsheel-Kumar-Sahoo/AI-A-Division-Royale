// wave-manager.js - wave flow: intro banner -> spawning (respecting the on-screen cap) -> wave complete ->
// upgrade pick -> next wave. Decides WHAT spawns (cast, scaling, boss + minions on every 5th wave); the game
// scene decides how to create it (callbacks). Also holds applyUpgrade() for the between-wave upgrade picks.
// Imports: CONFIG, utils. Exports: WaveManager, applyUpgrade.

import { CONFIG } from '../config.js';
import { shuffle } from '../utils.js';

const W = CONFIG.waves;
const B = CONFIG.boss;

// Applies an upgrade to the player. Returns a short text for the floating label.
export function applyUpgrade(p, key) {
  const u = W.upgrades[key];
  if (!u) return '';
  switch (key) {
    case 'hp':
      p.maxHp += u.amount;
      p.hp = Math.min(p.maxHp, p.hp + u.amount);
      return '+' + u.amount + ' MAX HP';
    case 'damage':
      p.dmgMul += u.amount;
      return '+' + Math.round(u.amount * 100) + '% DAMAGE';
    case 'speed':
      p.speedMul += u.amount;
      return '+' + Math.round(u.amount * 100) + '% SPEED';
    case 'special':
      p.meter = Math.min(CONFIG.combat.specialMax, p.meter + u.amount);
      p.meterGain += u.gainBonus;
      return 'SPECIAL CHARGED!';
    case 'heal': {
      const h = Math.round(p.maxHp * u.amount);
      p.hp = Math.min(p.maxHp, p.hp + h);
      return '+' + h + ' HP';
    }
    default:
      return '';
  }
}

export class WaveManager {
  // o: { roster, playerId, diff, settings,
  //      onSpawn(spec), onWaveStart(n, isBoss, total, cast, bossChar), onWaveClear(n), onUpgrade(n) }
  constructor(o) {
    this.roster = o.roster;
    this.playerId = o.playerId;
    this.diff = o.diff;
    this.settings = o.settings || {};
    this.cb = o;
    this.wave = 0;
    this.state = 'idle'; // 'intro' | 'fight' | 'clear' | 'upgrade'
    this.timer = 0;
    this.spawnT = 0;
    this.toSpawn = 0;
    this.total = 0;
    this.bossLeft = 0;
    this.bossChar = null;
    this.lastBossId = null;
    this.side = 1;
    this.cast = [];
    this.bag = [];
  }

  get isBossWave() { return this.wave > 0 && this.wave % W.bossEvery === 0; }

  // Settings: bossMode 'specific' + bossId = always that classmate; otherwise random (never the same twice in a row).
  pickBoss(pool) {
    if (this.settings.bossMode === 'specific') {
      const c = pool.find((r) => r.id === this.settings.bossId);
      if (c) return c;
    }
    const fresh = pool.filter((c) => c.id !== this.lastBossId);
    const list = fresh.length ? fresh : pool;
    return list[Math.floor(Math.random() * list.length)];
  }

  startWave(n) {
    this.wave = n;
    const boss = this.isBossWave;
    const others = this.roster.filter((c) => c.id !== this.playerId);
    const pool = others.length ? others : this.roster;

    let count;
    this.bossChar = null;
    if (boss) {
      const k = Math.floor(n / W.bossEvery);
      this.bossChar = this.pickBoss(pool);
      this.lastBossId = this.bossChar.id;
      count = Math.min(W.maxOnScreen - 1, B.minionsBase + (k - 1) * B.minionsPerBoss);
    } else {
      count = Math.min(W.maxPerWave, Math.floor(W.baseCount + n * W.perWave));
    }
    this.bossLeft = boss ? 1 : 0;
    this.total = count + this.bossLeft;
    this.toSpawn = this.total;

    const minions = this.bossChar ? pool.filter((c) => c.id !== this.bossChar.id) : pool;
    this.cast = shuffle(minions.length ? minions : pool).slice(0, W.castSize);
    this.bag = [];

    this.state = 'intro';
    this.timer = W.bannerTime;
    this.spawnT = 0;
    this.cb.onWaveStart(n, boss, this.total, this.cast, this.bossChar);
  }

  nextWave() { this.startWave(this.wave + 1); }

  nextCharacter() {
    if (!this.bag.length) this.bag = shuffle(this.cast);
    return this.bag.pop();
  }

  spawnOne() {
    const n = this.wave;
    const hpScale = 1 + W.hpScale * (n - 1);
    const dmgScale = (1 + W.damageScale * (n - 1)) * this.diff.damageMul;

    let spec;
    if (this.bossLeft > 0) { // the boss always comes first
      this.bossLeft--;
      spec = {
        character: this.bossChar, boss: true,
        hpMul: hpScale * B.hpMultiplier,
        dmgMul: dmgScale * B.damageMul,
        scale: B.sizeScale,
        side: 1,
      };
    } else {
      spec = {
        character: this.nextCharacter(), boss: false,
        hpMul: hpScale * W.enemyHpMul,
        dmgMul: dmgScale * W.enemyDamageMul,
        scale: 1,
        side: this.side,
      };
      this.side = -this.side;
    }
    this.toSpawn--;
    this.cb.onSpawn(spec);
  }

  // alive = enemies currently alive on screen
  update(dt, alive) {
    switch (this.state) {
      case 'intro':
        this.timer -= dt;
        if (this.timer <= 0) { this.state = 'fight'; this.spawnT = 0; }
        break;
      case 'fight':
        this.spawnT -= dt;
        if (this.toSpawn > 0 && this.spawnT <= 0 && alive < W.maxOnScreen) {
          this.spawnOne();
          this.spawnT = W.spawnInterval;
          break; // `alive` is stale after a spawn, so never check for "cleared" in the same step
        }
        if (this.toSpawn === 0 && alive === 0) {
          this.state = 'clear';
          this.timer = W.bannerTime;
          this.cb.onWaveClear(this.wave);
        }
        break;
      case 'clear':
        this.timer -= dt;
        if (this.timer <= 0) {
          this.state = 'upgrade';
          this.cb.onUpgrade(this.wave);
        }
        break;
      default:
        break;
    }
  }
}
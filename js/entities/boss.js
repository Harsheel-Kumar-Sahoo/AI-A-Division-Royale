// boss.js - the boss: a big Fighter with SUPER ARMOR (normal hits only make it flinch; enough accumulated
// damage staggers it), its own brain, and three telegraphed attack patterns (charge, ground slam, projectile
// barrage) plus a RAGE phase below 40% HP (faster, harder hitting, red aura). It also uses its class special
// and normal melee when the player is close. Patterns run in the 'pattern' state: wind-up (red warning) ->
// act -> recover (dazed stars, a window to hit it).
// Imports: Fighter, CONFIG, utils. Exports: Boss.

import { Fighter } from './fighter.js';
import { CONFIG } from '../config.js';
import { rand, pick, clamp } from '../utils.js';

const B = CONFIG.boss;
const A = CONFIG.arena;
const C = CONFIG.combat;
const TAU = Math.PI * 2;
const INK = CONFIG.theme.ink;
const PATTERNS = ['charge', 'slam', 'barrage'];
const SHOT_KINDS = ['book', 'chalk', 'plane'];

function star5(ctx, x, y, r, fill) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = (i / 10) * TAU - Math.PI / 2;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

export class Boss extends Fighter {
  // opts: Fighter options + { diff }
  constructor(character, sheet, opts = {}) {
    super(character, sheet, opts);
    this.isBoss = true;
    this.armor = true;          // combat.js calls absorb() instead of enterHurt()
    this.keepFacing = true;
    this.fadeOnKO = true;
    this.tagSize = 22;
    this.diff = opts.diff || CONFIG.ai.difficulty.normal;
    this.stagger = 0;
    this.pat = null;            // current pattern: { type, phase: 'wind'|'act'|'recover', t, dur, ... }
    this.lastPat = '';
    this.cd = 1.4;              // time until the next pattern
    this.meleeCd = 1.0;
    this.raged = false;
    this.aw = null;             // AI world { player, tokens, combat }, set every step by think()
  }

  // ---------- armor ----------
  // Called by combat.js for every clean hit that does not kill.
  absorb(dmg, dir, power) {
    if (this.state === 'ko') return;
    if (this.state !== 'pattern') this.vx += dir * power * 0.25;
    this.stagger += dmg;
    if (this.stagger >= this.maxHp * B.staggerFrac) {
      this.stagger = 0;
      this.pat = null;
      this.enterHurt(B.staggerTime, dir * 220, 0);
      this.cd = Math.max(this.cd, 0.8);
      const w = this.world;
      if (w.particles) {
        w.particles.text(this.x, this.y - 330 * this.scale * 0.6, 'STAGGERED!', { color: '#ff9f43', size: 30, life: 1.0 });
        w.particles.stars(this.x, this.y - 150 * this.scale * 0.6, 8, '#ff9f43');
      }
      if (w.camera) w.camera.shake(8, 0.25);
    }
  }

  // ---------- rage ----------
  enterRage() {
    this.raged = true;
    this.speedMul *= B.rageSpeedMul;
    this.dmgMul *= B.rageDamageMul;
    this.aura = '#ff3b3b';
    this.stagger = 0;
    this.attack = null;
    this.pat = { type: 'roar', phase: 'act', t: 0, dur: 1.0 };
    this.setState('pattern');
    this.vx = 0;
    this.an.play('special', { restart: true, fit: 1.0 });
    const w = this.world;
    const s = this.scale;
    if (w.camera) w.camera.shake(16, 0.9);
    if (w.audio) w.audio.play('bossIntro');
    if (w.particles) {
      w.particles.ring(this.x, this.y - 6, 340, { color: '#ff4d4d', life: 0.8, squash: 0.22, width: 14 });
      w.particles.ring(this.x, this.y - 6, 200, { color: '#ffb347', life: 0.6, squash: 0.22, width: 10 });
      w.particles.dust(this.x, this.y, 10);
      w.particles.text(this.x, this.y - 190 * s, 'ENRAGED!', { color: '#ff4d4d', size: 40, life: 1.4, vy: -50 });
    }
  }

  // ---------- brain ----------
  // world = { player, tokens, combat }. Call once per step before update().
  think(dt, world) {
    this.aw = world;
    const it = this.intent;
    it.moveX = 0;
    it.block = false;
    const p = world.player;
    if (this.state === 'ko' || !p) return;

    const dx = p.x - this.x;
    const dist = Math.abs(dx);
    const dir = dx >= 0 ? 1 : -1;
    const busy = this.state === 'attack' || this.state === 'special' || this.state === 'pattern' || this.state === 'hurt';
    if (!busy) this.facing = dir;
    if (this.cd > 0) this.cd -= dt;
    if (this.meleeCd > 0) this.meleeCd -= dt;
    if (busy || p.state === 'ko') return;

    const rm = this.raged ? B.rageSpeedMul : 1;
    if (this.meter >= C.specialMax && dist < 260) { this.press('special'); return; }
    if (this.cd <= 0) { this.startPattern(this.choose(dist)); return; }

    if (dist <= B.meleeRange) {
      if (this.meleeCd <= 0) {
        this.press(Math.random() < 0.6 ? 'punch' : 'kick');
        this.meleeCd = rand(B.meleeCooldown[0], B.meleeCooldown[1]) / rm;
      }
    } else {
      it.moveX = dir * 0.75;
    }
  }

  choose(dist) {
    const w = {
      charge: dist > 240 ? 3 : 1,
      slam: dist < 420 ? 3 : 1,
      barrage: dist > 280 ? 3 : 1,
    };
    if (this.lastPat) w[this.lastPat] *= 0.25;
    let total = 0;
    for (const k of PATTERNS) total += w[k];
    let r = Math.random() * total;
    for (const k of PATTERNS) {
      r -= w[k];
      if (r <= 0) return k;
    }
    return 'slam';
  }

  // ---------- patterns ----------
  startPattern(type) {
    const cfg = B[type];
    const rm = this.raged ? B.rageSpeedMul : 1;
    this.pat = { type, phase: 'wind', t: 0, dur: cfg.windup / rm, hit: false, shots: 0, shotT: 0, dir: this.facing, extra: 0 };
    this.lastPat = type;
    this.attack = null;
    this.setState('pattern');
    this.vx = 0;
    if (type === 'charge') this.an.play('block', { restart: true });
    else if (type === 'slam') this.an.play('special', { restart: true, fit: this.pat.dur + 0.4 / rm });
    else this.an.play('idle', { restart: true });
    if (this.world.audio) this.world.audio.play('deny');
  }

  endPattern() {
    this.pat = null;
    this.setState('idle');
    this.an.play('idle', { restart: true });
    const rm = this.raged ? B.rageSpeedMul : 1;
    this.cd = rand(B.cooldown[0], B.cooldown[1]) / rm;
  }

  // The 'pattern' state is handled here; every other state uses the normal Fighter logic.
  updateFree(dt) {
    if (this.state === 'pattern') { this.updatePattern(dt); return; }
    super.updateFree(dt);
  }

  update(dt) {
    if (this.state === 'ko') this.pat = null;
    super.update(dt);
    if (!this.raged && this.state !== 'ko' && this.hp <= this.maxHp * B.rageThreshold) this.enterRage();
  }

  updatePattern(dt) {
    const p = this.pat;
    if (!p) { this.setState('idle'); return; }
    const aw = this.aw || {};
    const pl = aw.player;
    const rm = this.raged ? B.rageSpeedMul : 1;
    p.t += dt;

    if (p.type === 'roar') {
      this.vx = 0;
      if (p.t >= p.dur) this.endPattern();
      return;
    }
    const cfg = B[p.type];

    if (p.phase === 'wind') {
      this.vx = 0;
      if (pl && pl.state !== 'ko' && p.t < p.dur * 0.7) this.facing = pl.x >= this.x ? 1 : -1; // aim, then lock
      if (p.t >= p.dur) {
        p.dir = this.facing;
        p.t = 0;
        p.phase = 'act';
        this.beginAct(p, cfg, aw, pl);
      }
      return;
    }

    if (p.phase === 'act') {
      this.runAct(dt, p, cfg, aw, pl);
      return;
    }

    // recover: the boss is dazed (stars) and open to attack
    this.vx = 0;
    if (p.t >= (cfg.recover + p.extra) / (1 + (rm - 1) * 0.5)) this.endPattern();
  }

  beginAct(p, cfg, aw, pl) {
    const w = this.world;
    if (p.type === 'charge') {
      p.hit = false;
      this.an.play('kick', { restart: true, fit: cfg.duration });
      if (w.audio) w.audio.play('special');
      if (w.particles) w.particles.dust(this.x, A.floorY, 6);
    } else if (p.type === 'slam') {
      this.slamImpact(p, cfg, aw, pl);
    } else {
      p.shots = 0;
      p.shotT = 0;
    }
  }

  slamImpact(p, cfg, aw, pl) {
    const w = this.world;
    const r = cfg.radius;
    if (w.particles) {
      w.particles.ring(this.x, A.floorY - 6, r, { color: '#ff8a65', life: 0.6, squash: 0.2, width: 14 });
      w.particles.ring(this.x, A.floorY - 6, r * 0.6, { color: '#fff7c2', life: 0.45, squash: 0.2, width: 9 });
      w.particles.dust(this.x, A.floorY, 14);
      w.particles.stars(this.x, A.floorY - 60, 8, '#ffb347');
    }
    if (w.camera) { w.camera.shake(cfg.shake, 0.6); w.camera.hitPause(0.08); }
    if (w.audio) w.audio.play('special');
    if (pl && pl.state !== 'ko' && aw.combat && Math.abs(pl.x - this.x) <= r && Math.abs(pl.y - this.y) <= cfg.reach) {
      aw.combat.applyHit(this, pl, { base: cfg.damage, kb: 'heavy', kind: 'special', launch: true, sfx: 'kick' });
    }
    p.phase = 'recover';
    p.t = 0;
    this.an.play('idle', { restart: true });
  }

  runAct(dt, p, cfg, aw, pl) {
    const w = this.world;

    if (p.type === 'charge') {
      this.vx = p.dir * cfg.speed * (this.raged ? 1.1 : 1);
      if (w.particles && Math.random() < 0.5) w.particles.dust(this.x - p.dir * 30, A.floorY, 1);

      if (!p.hit && pl && pl.state !== 'ko' && aw.combat && Math.abs(pl.x - this.x) < 80 && pl.y > this.y - 100) {
        const landed = aw.combat.applyHit(this, pl, { base: cfg.damage, kb: 'heavy', kind: 'melee', sfx: 'kick', dir: p.dir });
        if (landed) p.hit = true;
      }

      const wall = this.x <= A.boundsLeft + 30 || this.x >= A.boundsRight - 30;
      if (wall || p.t >= cfg.duration) {
        this.vx = 0;
        p.phase = 'recover';
        p.t = 0;
        p.extra = wall ? 0.6 : 0;
        this.an.play('idle', { restart: true });
        if (w.particles) {
          w.particles.dust(this.x, A.floorY, 8);
          if (wall) w.particles.stars(this.x, A.floorY - 150, 6, '#ffd93d');
        }
        if (w.camera) w.camera.shake(wall ? 14 : 8, 0.3);
        if (w.audio) w.audio.play('land');
      }
      return;
    }

    // barrage
    this.vx = 0;
    const total = cfg.count + (this.raged ? cfg.rageExtra : 0);
    p.shotT -= dt;
    if (p.shots < total && p.shotT <= 0) {
      p.shots++;
      p.shotT = cfg.interval;
      if (pl && pl.state !== 'ko') this.facing = pl.x >= this.x ? 1 : -1;
      const low = Math.random() < 0.5; // low shots: jump them. High shots: block them
      if (aw.combat) {
        aw.combat.projectiles.spawn({
          x: this.x + this.facing * 40 * this.scale,
          y: A.floorY - (low ? 45 : 115),
          vx: this.facing * cfg.speed, vy: 0,
          owner: this, damage: cfg.damage, kind: pick(SHOT_KINDS),
        });
      }
      this.an.play('throw', { restart: true, fit: 0.25 });
      if (w.audio) w.audio.play('swing');
    }
    if (p.shots >= total && p.shotT <= 0) {
      p.phase = 'recover';
      p.t = 0;
      this.an.play('idle', { restart: true });
    }
  }

  // ---------- drawing ----------
  drawTelegraph(ctx, p) {
    const prog = clamp(p.t / p.dur, 0, 1);
    const floor = A.floorY;
    ctx.save();
    if (p.type === 'charge') {
      const len = B.charge.speed * B.charge.duration;
      const x0 = this.x;
      const x1 = x0 + this.facing * len;
      ctx.globalAlpha = 0.2 + 0.35 * prog + 0.1 * Math.sin(this.time * 30);
      ctx.fillStyle = '#ff3b3b';
      ctx.fillRect(Math.min(x0, x1), floor - 6, len, 24);
    } else if (p.type === 'slam') {
      const r = B.slam.radius;
      ctx.beginPath();
      ctx.ellipse(this.x, floor + 6, r, r * 0.2, 0, 0, TAU);
      ctx.globalAlpha = 0.14 + 0.08 * Math.sin(this.time * 24);
      ctx.fillStyle = '#ff3b3b';
      ctx.fill();
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#ff3b3b';
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(this.x, floor + 6, Math.max(1, r * prog), Math.max(1, r * 0.2 * prog), 0, 0, TAU);
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#ff3b3b';
      ctx.fill();
    }
    ctx.restore();
  }

  render(ctx) {
    const s = this.scale;
    const alive = this.state !== 'ko';
    const p = this.pat;
    const winding = alive && this.state === 'pattern' && p && p.phase === 'wind';

    if (winding) this.drawTelegraph(ctx, p);

    if (this.raged && alive) { // red glow behind the body
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
      const cy = this.y - 85 * s;
      const g = ctx.createRadialGradient(this.x, cy, 20, this.x, cy, 190 * s);
      g.addColorStop(0, 'rgba(255,50,40,' + (0.28 + 0.12 * pulse) + ')');
      g.addColorStop(1, 'rgba(255,50,40,0)');
      ctx.fillStyle = g;
      ctx.fillRect(this.x - 200 * s, cy - 200 * s, 400 * s, 400 * s);
    }

    super.render(ctx);

    if (alive && this.state === 'pattern' && p && p.phase === 'recover' && p.type !== 'roar') {
      const hy = this.y - 168 * s;
      for (let i = 0; i < 3; i++) { // dizzy stars circling the head
        const a = this.time * 5 + (i * TAU) / 3;
        star5(ctx, this.x + Math.cos(a) * 36 * s, hy + Math.sin(a) * 9, 9, '#ffd93d');
      }
    }

    if (winding) { // exclamation mark warning
      const y = this.y - 178 * s - 62 - Math.abs(Math.sin(this.time * 14)) * 8;
      ctx.save();
      ctx.font = '900 56px ' + CONFIG.theme.font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 10;
      ctx.strokeStyle = INK;
      ctx.strokeText('!', this.x, y);
      ctx.fillStyle = '#ff4d4d';
      ctx.fillText('!', this.x, y);
      ctx.restore();
    }
  }
}
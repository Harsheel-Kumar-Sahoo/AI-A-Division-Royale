// ai.js - enemy brains: the attack-token system (max N enemies attack at once; the rest pace around at a
// distance) and the behaviour that drives an Enemy's intent every step: approach / circle, request a token,
// engage (walk in and swing, or keep range and throw), react to the player's attacks with block or dodge.
// Imports: CONFIG, utils. Exports: AttackTokens, initAI, thinkEnemy.

import { CONFIG } from '../config.js';
import { rand, chance } from '../utils.js';

const AI = CONFIG.ai;
const C = CONFIG.combat;

export class AttackTokens {
  constructor(max) {
    this.max = max;
    this.holders = new Set();
  }
  request(e) {
    if (this.holders.has(e)) return true;
    if (this.holders.size < this.max) { this.holders.add(e); return true; }
    return false;
  }
  release(e) { this.holders.delete(e); }
  has(e) { return this.holders.has(e); }
  get used() { return this.holders.size; }
  reset() { this.holders.clear(); }
}

export function initAI(e, diff) {
  const ranged = !!e.cls.ranged;
  e.ai = {
    diff: diff || AI.difficulty.normal,
    mode: 'circle',          // 'circle' (waiting for a token) | 'engage' (holds a token and attacks)
    attackDelay: rand(0.8, 2.0),
    desired: ranged ? AI.rangedKeepDistance * rand(0.85, 1.15) : rand(AI.circleDistance[0], AI.circleDistance[1]),
    circleDir: chance(0.5) ? 1 : -1,
    circleT: rand(0.6, 1.6),
    tokenT: 0,
    attacked: false,         // an attack was ordered during this engage
    react: null,             // the player attack we already reacted to
    blockT: 0,
    dodgeT: 0,
  };
}

// world = { player, tokens }
export function thinkEnemy(e, dt, world) {
  const a = e.ai;
  const it = e.intent;
  const tokens = world.tokens;
  const p = world.player;
  it.moveX = 0;
  it.block = false;

  if (e.state === 'ko') { tokens.release(e); return; }

  if (e.state === 'hurt') {
    // knocked around: give the token back and wait a moment before trying again
    tokens.release(e);
    a.mode = 'circle';
    a.attacked = false;
    a.blockT = 0;
    a.dodgeT = 0;
    a.attackDelay = Math.max(a.attackDelay, rand(0.5, 1.1));
    return;
  }

  if (!p || p.state === 'ko') { tokens.release(e); a.mode = 'circle'; a.attacked = false; return; }

  const dx = p.x - e.x;
  const dist = Math.abs(dx);
  const dir = dx >= 0 ? 1 : -1;
  const busy = e.state === 'attack' || e.state === 'special';
  if (!busy) e.facing = dir;

  if (a.blockT > 0) a.blockT -= dt;
  if (a.dodgeT > 0) a.dodgeT -= dt;
  a.attackDelay -= dt;

  if (busy) return; // swinging: nothing else to decide

  // The attack is over: hand the token back and wait before the next one
  if (a.attacked) {
    a.attacked = false;
    tokens.release(e);
    a.mode = 'circle';
    a.attackDelay = rand(AI.attackDelay[0], AI.attackDelay[1]) / a.diff.speedMul;
  }

  // ---- react to the player's attacks (block or jump away) ----
  const pa = p.state === 'attack' && p.attack && !p.attack.def.ranged ? p.attack : null;
  if (pa && pa !== a.react && dist < AI.reactRange && p.facing === dir && e.onGround) {
    a.react = pa;
    const r = Math.random();
    if (r < a.diff.block && !e.blockLock && e.stamina > 20) {
      a.blockT = rand(0.35, 0.6);
    } else if (r < a.diff.block + a.diff.dodge) {
      e.press('jump');
      a.dodgeT = 0.45;
    }
  } else if (p.state === 'special' && a.react !== 'sp' && dist < 320 && e.onGround) {
    a.react = 'sp';
    if (chance(a.diff.dodge * 2.5)) { e.press('jump'); a.dodgeT = 0.5; }
  } else if (p.state !== 'special' && a.react === 'sp') {
    a.react = null;
  }

  if (a.blockT > 0) { it.block = true; return; }
  if (a.dodgeT > 0) { it.moveX = -dir * 0.8; return; }

  const ranged = !!e.cls.ranged;

  // ---- engage: this enemy holds an attack token ----
  if (a.mode === 'engage') {
    a.tokenT += dt;
    if (a.tokenT > AI.engageTimeout) {
      tokens.release(e);
      a.mode = 'circle';
      a.attackDelay = rand(AI.attackDelay[0], AI.attackDelay[1]);
      return;
    }

    if (e.meter >= C.specialMax && dist < 190) {
      e.press('special');
      a.attacked = true;
      return;
    }

    if (ranged) {
      const keep = AI.rangedKeepDistance;
      if (dist < 100) {
        e.press('punch');
        a.attacked = true;
      } else if (dist < keep * 0.55) {
        it.moveX = -dir * 0.8;
      } else if (dist > 650) {
        it.moveX = dir * 0.8;
      } else {
        e.press('kick'); // ranged classes throw on kick
        a.attacked = true;
      }
    } else if (dist > 118) {
      it.moveX = dir; // walk in
    } else {
      e.press(dist <= 98 && chance(0.6) ? 'punch' : 'kick');
      a.attacked = true;
    }
    return;
  }

  // ---- circle: wait around at a distance until a token is free ----
  const lo = a.desired - 45;
  const hi = a.desired + 45;
  if (dist > hi) {
    it.moveX = dir * 0.85;
  } else if (dist < lo) {
    it.moveX = -dir * 0.6;
  } else {
    a.circleT -= dt;
    if (a.circleT <= 0) {
      a.circleDir = -a.circleDir;
      a.circleT = rand(0.8, 2.0);
    }
    it.moveX = a.circleDir * 0.3;
  }

  if (a.attackDelay <= 0 && tokens.request(e)) {
    a.mode = 'engage';
    a.tokenT = 0;
    a.attacked = false;
  }
}
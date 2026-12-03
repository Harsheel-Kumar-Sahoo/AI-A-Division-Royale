// hud.js - in-game overlay: player + target health/special/stamina bars with a lagging damage trail,
// face portraits, wave pill, enemies-left / KO counters, buff timers, combo counter, the big BOSS health bar
// (name + photo + rage marker), and control hints.
// Imports: CONFIG, utils. Exports: HUD.

import { CONFIG } from '../config.js';
import { roundRectPath, clamp } from '../utils.js';

const C = CONFIG.combat;
const INK = CONFIG.theme.ink;
const TAU = Math.PI * 2;
const PANEL_W = 450;
const BUFFS = [
  ['speed', 'SPEED', '#4aa3ff'],
  ['damage', 'DAMAGE', '#ffb347'],
  ['shield', 'SHIELD', '#9ad1ff'],
];

function hpColor(f) { return f > 0.5 ? '#4cd964' : f > 0.25 ? '#ffcc00' : '#ff4d4d'; }

function bar(ctx, x, y, w, h, frac, lag, color, right) {
  frac = clamp(frac, 0, 1);
  lag = clamp(lag, 0, 1);
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fill();
  ctx.save();
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.clip();
  if (lag > frac) {
    const lw = w * lag;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(right ? x + w - lw : x, y, lw, h);
  }
  if (frac > 0) {
    const fw = w * frac;
    const fx = right ? x + w - fw : x;
    ctx.fillStyle = color;
    ctx.fillRect(fx, y, fw, h);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(fx, y, fw, h * 0.4);
  }
  ctx.restore();
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function label(ctx, text, x, y, size, align, color) {
  ctx.font = '900 ' + size + 'px ' + CONFIG.theme.font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.28;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color || '#fff';
  ctx.fillText(text, x, y);
}

export class HUD {
  constructor() {
    this.t = 0;
    this.lagP = 1;
    this.lagT = 1;
    this.lagB = 1;
    this.lastTarget = null;
    this.lastBoss = null;
    this.pop = 0;
    this.lastCombo = 0;
  }

  // target = recently hit normal enemy (or null), boss = the boss fighter (or null)
  update(dt, player, target, boss) {
    this.t += dt;
    const lag = (cur, frac) => (frac < cur ? Math.max(frac, cur - dt * 0.45) : frac);
    this.lagP = lag(this.lagP, player.hp / player.maxHp);
    if (target) {
      const frac = target.hp / target.maxHp;
      if (target !== this.lastTarget) { this.lagT = frac; this.lastTarget = target; }
      else this.lagT = lag(this.lagT, frac);
    } else {
      this.lastTarget = null;
    }
    if (boss) {
      const frac = boss.hp / boss.maxHp;
      if (boss !== this.lastBoss) { this.lagB = frac; this.lastBoss = boss; }
      else this.lagB = lag(this.lagB, frac);
    } else {
      this.lastBoss = null;
    }
    if (player.combo > this.lastCombo) this.pop = 1;
    this.lastCombo = player.combo;
    this.pop = Math.max(0, this.pop - dt * 5);
  }

  panel(ctx, f, x, y, right, lagFrac) {
    const fr = 31;
    const fcx = right ? x + PANEL_W - 36 : x + 36;
    const fcy = y + 38;

    ctx.beginPath();
    ctx.arc(fcx, fcy, fr + 4, 0, TAU);
    ctx.fillStyle = f.color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(fcx, fcy, fr, 0, TAU);
    ctx.clip();
    ctx.drawImage(f.ch.face, fcx - fr, fcy - fr, fr * 2, fr * 2);
    ctx.restore();

    const bw = 370;
    const bx = right ? x : x + 80;
    label(ctx, f.name, right ? bx + bw : bx, y + 9, 20, right ? 'right' : 'left');

    // health
    const frac = f.hp / f.maxHp;
    bar(ctx, bx, y + 22, bw, 22, frac, lagFrac, hpColor(frac), right);
    label(ctx, Math.ceil(f.hp) + ' / ' + f.maxHp, bx + bw / 2, y + 33, 13, 'center');

    // special meter
    const sw = bw * 0.8;
    const sx = right ? bx + bw - sw : bx;
    const full = f.meter >= C.specialMax;
    const sc = full ? (Math.floor(this.t * 6) % 2 ? '#ffd93d' : '#ff9f1c') : '#4aa3ff';
    bar(ctx, sx, y + 49, sw, 11, f.meter / C.specialMax, f.meter / C.specialMax, sc, right);
    if (full) label(ctx, 'SPECIAL READY', sx + sw / 2, y + 55, 10, 'center');

    // stamina (only when it matters)
    if (f.stamina < C.blockStaminaMax - 0.5 || f.state === 'block') {
      const stw = bw * 0.55;
      const stx = right ? bx + bw - stw : bx;
      bar(ctx, stx, y + 65, stw, 6, f.stamina / C.blockStaminaMax, f.stamina / C.blockStaminaMax, f.blockLock ? '#ff6b6b' : '#6ee7a8', right);
    }
  }

  bossBar(ctx, b) {
    const x = 500, y = 36, w = 550, h = 26;
    const frac = b.hp / b.maxHp;
    const rage = b.raged;
    const col = rage ? (Math.floor(this.t * 8) % 2 ? '#ff3b3b' : '#ff7a3b') : '#e0453a';

    label(ctx, 'BOSS \u00B7 ' + b.name.toUpperCase() + (rage ? ' \u00B7 ENRAGED' : ''), x + w / 2, 18, 20, 'center', rage ? '#ff7a7a' : '#ffb3b3');
    bar(ctx, x, y, w, h, frac, this.lagB, col, false);
    // tick where the boss enrages
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x + w * CONFIG.boss.rageThreshold - 1.5, y - 3, 3, h + 6);
    label(ctx, Math.ceil(b.hp) + ' / ' + b.maxHp, x + w / 2, y + h / 2 + 1, 14, 'center');

    // portrait
    const fcx = x + w + 52, fcy = y + 4, fr = 32;
    ctx.beginPath();
    ctx.arc(fcx, fcy, fr + 5, 0, TAU);
    ctx.fillStyle = rage ? '#ff3b3b' : '#e0453a';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(fcx, fcy, fr, 0, TAU);
    ctx.clip();
    ctx.drawImage(b.ch.face, fcx - fr, fcy - fr, fr * 2, fr * 2);
    ctx.restore();
  }

  buffPills(ctx, p) {
    let x = 20;
    for (const [key, name, color] of BUFFS) {
      const left = p.buffs[key];
      if (left <= 0) continue;
      const frac = clamp(left / CONFIG.pickups.types[key].duration, 0, 1);
      roundRectPath(ctx, x, 98, 126, 22, 11);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fill();
      ctx.save();
      roundRectPath(ctx, x, 98, 126, 22, 11);
      ctx.clip();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = color;
      ctx.fillRect(x, 98, 126 * frac, 22);
      ctx.restore();
      roundRectPath(ctx, x, 98, 126, 22, 11);
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
      label(ctx, name + ' ' + Math.ceil(left) + 's', x + 63, 109, 13, 'center');
      x += 134;
    }
  }

  // d: { player, target|null, bossFighter|null, wave, bossWave, left, kills, touch }
  render(ctx, d) {
    const p = d.player;
    this.panel(ctx, p, 20, 14, false, this.lagP);
    if (d.bossFighter) this.bossBar(ctx, d.bossFighter);
    else if (d.target) this.panel(ctx, d.target, 1280 - 215 - PANEL_W, 14, true, this.lagT); // right edge kept clear for the pause/fullscreen buttons
    this.buffPills(ctx, p);

    // wave pill + counters
    roundRectPath(ctx, 530, 88, 220, 32, 16);
    ctx.fillStyle = d.bossWave ? 'rgba(120,20,20,0.7)' : 'rgba(0,0,0,0.5)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = d.bossWave ? 'rgba(255,120,120,0.8)' : 'rgba(255,255,255,0.4)';
    ctx.stroke();
    label(ctx, (d.bossWave ? 'BOSS WAVE ' : 'WAVE ') + d.wave, 640, 105, 17, 'center', '#fff6c8');
    label(ctx, 'Left: ' + d.left + '   KOs: ' + d.kills, 640, 134, 16, 'center', '#ffd93d');

    // combo counter
    if (p.combo >= 2 && p.comboTimer > 0) {
      const a = clamp(p.comboTimer / 0.35, 0, 1);
      const bonus = Math.min(C.comboBonusMax, p.combo * C.comboBonusPerHit);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(26, 160);
      ctx.scale(1 + 0.5 * this.pop, 1 + 0.5 * this.pop);
      label(ctx, p.combo + ' HIT COMBO!', 0, 0, 34, 'left', '#ffd93d');
      label(ctx, '+' + Math.round(bonus * 100) + '% damage', 2, 30, 18, 'left', '#fff');
      ctx.restore();
    }

    // controls hint (keyboard only)
    if (!d.touch) {
      label(ctx, 'A/D move  \u00B7  W jump  \u00B7  J punch  \u00B7  K kick/throw  \u00B7  L special  \u00B7  S block  \u00B7  P pause  \u00B7  M sound',
        640, 700, 15, 'center', 'rgba(255,255,255,0.85)');
    }
  }
}
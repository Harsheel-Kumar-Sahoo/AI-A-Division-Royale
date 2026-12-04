// duel-scene.js - DUEL mode: local 2-player (or Player 1 vs. a Computer opponent), best of 3 rounds, 60 s timer.
// Round flow: intro (ROUND n / FIGHT!) -> fight -> K.O. / TIME -> winner -> next round or match end screen.
// Fighters always face each other. Draws give both a point; a tied match goes to sudden death.
// Params: { p1: rosterId, p2: rosterId, cpu: boolean } (without fighters it sends you to the select screen).
// Imports: Scene, CONFIG, utils, Camera, ParticleSystem, ProjectilePool, Player, Enemy, Combat, AttackTokens, initAI,
//          Background, HUD. Exports: DuelScene.

import { Scene } from '../core/scene-manager.js';
import { CONFIG } from '../config.js';
import { roundRectPath, pointInRect, clamp, easeOutBack } from '../utils.js';
import { Camera } from '../core/camera.js';
import { ParticleSystem } from '../entities/particle.js';
import { ProjectilePool } from '../entities/projectile.js';
import { Player } from '../entities/player.js';
import { Enemy } from '../entities/enemy.js';
import { Combat } from '../systems/combat.js';
import { AttackTokens, initAI } from '../systems/ai.js';
import { Background } from '../systems/backgrounds.js';
import { HUD } from '../ui/hud.js';

const D = CONFIG.duel;
const INK = CONFIG.theme.ink;
const FONT = CONFIG.theme.font;
const TAU = Math.PI * 2;
const FREE = new Set(['idle', 'walk', 'jump', 'block']); // states in which a fighter turns to face the opponent
const END_DELAY = 1.2; // seconds before the end-screen buttons react (so button-mashing does not skip it)
const END_BTNS = [
  { x: 130, y: 582, w: 300, h: 60, label: 'Rematch' },
  { x: 490, y: 582, w: 300, h: 60, label: 'Change Fighters' },
  { x: 850, y: 582, w: 300, h: 60, label: 'Menu' },
];
const P1_COLOR = '#ffd93d';
const P2_COLOR = '#6fd3ff';

function label(ctx, text, x, y, size, align, color) {
  ctx.font = '900 ' + size + 'px ' + FONT;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.28;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color || '#fff';
  ctx.fillText(text, x, y);
}

function bigText(ctx, text, y, size, color, alpha, scale) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(640, y);
  ctx.rotate(-0.04);
  ctx.scale(scale, scale);
  let s = size;
  ctx.font = '900 ' + s + 'px ' + FONT;
  while (s > 40 && ctx.measureText(text).width > 1100) {
    s -= 6;
    ctx.font = '900 ' + s + 'px ' + FONT;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = s * 0.14;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// "P1" / "P2" / "CPU" chip above a fighter's name tag
function marker(ctx, f, text, color, t) {
  if (f.state === 'ko') return;
  const y = f.y - CONFIG.sprite.tagOffset * f.scale - 50 + Math.sin(t * 6) * 3;
  ctx.save();
  roundRectPath(ctx, f.x - 25, y - 12, 50, 24, 12);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.font = '900 15px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.fillText(text, f.x, y + 1);
  ctx.restore();
}

export class DuelScene extends Scene {
  enter(params) {
    const g = this.game;
    const p = params || {};
    const r1 = g.roster.find((c) => c.id === p.p1);
    const r2 = g.roster.find((c) => c.id === p.p2);
    if (!r1 || !r2 || r1 === r2) { // opened from the menu: choose the fighters first
      g.scenes.go('select', { mode: 'duel' });
      return;
    }

    this.params = { p1: r1.id, p2: r2.id, cpu: !!p.cpu };
    this.cpu = !!p.cpu;
    this.diff = CONFIG.ai.difficulty[g.settings.difficulty] || CONFIG.ai.difficulty.normal;

    this.camera = new Camera();
    this.particles = new ParticleSystem(CONFIG.pools.particles);
    this.projectiles = new ProjectilePool(CONFIG.pools.projectiles);
    const world = { audio: g.audio, particles: this.particles, camera: this.camera };

    this.p1 = new Player(r1, g.sprites.get(r1), { x: D.p1x, facing: 1, team: 0, group: 'p1', world });
    if (this.cpu) {
      this.tokens = new AttackTokens(1);
      this.p2 = new Enemy(r2, g.sprites.get(r2), {
        x: D.p2x, facing: -1, team: 1,
        speedMul: this.diff.speedMul, dmgMul: this.diff.damageMul, diff: this.diff, world,
      });
      this.p2.fadeOnKO = false;
    } else {
      this.p2 = new Player(r2, g.sprites.get(r2), { x: D.p2x, facing: -1, team: 1, group: 'p2', world });
    }
    this.p1.keepFacing = true; // the scene turns both fighters towards each other
    this.p2.keepFacing = true;
    this.fighters = [this.p1, this.p2];

    this.combat = new Combat({
      particles: this.particles, projectiles: this.projectiles, camera: this.camera, audio: g.audio,
      onKO: (a, t) => this.onKO(a, t),
      onHit: (a, t, dmg) => this.onHit(a, t, dmg),
    });
    this.hud = new HUD();

    this.t = 0;
    this.wins = [0, 0];
    this.need = Math.ceil(D.rounds / 2);
    this.round = 0;
    this.slow = 0;
    this.banner = null;
    this.bgOffset = Math.floor(Math.random() * CONFIG.waves.backgrounds.length);
    this.bg = null;
    this.phase = 'intro';
    this.finished = null;
    this.winnerIdx = -1;
    this.osel = 0;
    this.endT = 0;

    g.touch.setVisible(true);
    this.startRound();
  }

  exit() { this.game.touch.setVisible(false); }
  pause() { this.game.touch.setVisible(false); }
  resume(result) {
    if (result && result.pause && this.phase !== 'end') this.game.touch.setVisible(true);
  }

  // ---------- round flow ----------
  startRound() {
    const g = this.game;
    this.round++;
    const list = CONFIG.waves.backgrounds;
    this.bg = new Background(list[(this.bgOffset + this.round - 1) % list.length]);
    this.p1.reset(D.p1x, 1);
    this.p2.reset(D.p2x, -1);
    if (this.cpu) { initAI(this.p2, this.diff); this.tokens.reset(); }
    this.projectiles.clear();
    this.particles.clear();
    this.camera.reset();
    this.timeLeft = D.roundTime;
    this.phase = 'intro';
    this.phaseT = 0;
    this.slow = 0;
    this.banner = null;
    this.resolved = false;
    this.fightSfx = false;
    g.audio.play('waveStart');
  }

  endRound(reason) {
    if (this.phase !== 'fight') return;
    this.phase = 'ko';
    this.phaseT = 0;
    this.reason = reason;
    this.resolved = false;
    this.projectiles.clear();
    if (reason === 'time') {
      const fa = this.p1.hp / this.p1.maxHp;
      const fb = this.p2.hp / this.p2.maxHp;
      this.timeWinner = Math.abs(fa - fb) < 0.005 ? -1 : fa > fb ? 0 : 1;
      this.banner = { text: 'TIME!', sub: '', t: 0, dur: 0.8, color: '#ffffff' };
      this.game.audio.play('gameOver');
    } else {
      this.slow = 0.6;
      this.banner = { text: 'K.O.!', sub: '', t: 0, dur: 0.9, color: '#ffd93d' };
    }
  }

  resolveRound() {
    this.resolved = true;
    let w;
    if (this.reason === 'time') w = this.timeWinner;
    else {
      const ak = this.p1.state === 'ko';
      const bk = this.p2.state === 'ko';
      w = ak && bk ? -1 : ak ? 1 : 0;
    }
    if (w < 0) { this.wins[0]++; this.wins[1]++; } else this.wins[w]++;

    const m = Math.max(this.wins[0], this.wins[1]);
    this.finished = null;
    if (m >= this.need) {
      if (this.wins[0] === this.wins[1]) this.need = m + 1; // tied: sudden death
      else this.finished = this.wins[0] > this.wins[1] ? 0 : 1;
    }

    const msg = w < 0 ? 'DRAW!' : this.fighters[w].name.toUpperCase() + ' WINS!';
    this.banner = {
      text: msg, sub: this.wins[0] + '  -  ' + this.wins[1], t: 0,
      dur: Math.max(0.6, D.roundEndDelay - 0.8),
      color: w < 0 ? '#ffffff' : w === 0 ? P1_COLOR : P2_COLOR,
    };
    this.game.audio.play(w < 0 ? 'deny' : 'victory');
  }

  nextOrEnd() {
    if (this.finished !== null) this.finishMatch(this.finished);
    else this.startRound();
  }

  finishMatch(w) {
    this.phase = 'end';
    this.winnerIdx = w;
    this.endT = 0;
    this.osel = 0;
    this.banner = null;
    this.game.touch.setVisible(false);
    this.game.audio.play('victory');
  }

  // ---------- combat events ----------
  onKO() { this.endRound('ko'); }

  onHit(att, tgt, dmg) {
    const input = this.game.input;
    const strong = Math.min(1, 0.3 + dmg / 40);
    if (tgt === this.p1) input.rumble('p1', 110, strong, 0.4);
    else if (!this.cpu && tgt === this.p2) input.rumble('p2', 110, strong, 0.4);
  }

  // ---------- pause ----------
  openPause() {
    this.game.scenes.push('pause', {
      restart: { scene: 'duel', params: this.params, label: 'Restart Match' },
    });
  }

  // ---------- end screen ----------
  endAction(i) {
    const g = this.game;
    g.audio.play('ui');
    if (i === 0) g.scenes.go('duel', this.params);
    else if (i === 1) g.scenes.go('select', { mode: 'duel' });
    else g.scenes.go('menu');
  }

  updateEnd() {
    const input = this.game.input;
    const p = input.pointer;
    const n = END_BTNS.length;
    if (input.menuPressed('left')) this.osel = (this.osel + n - 1) % n;
    if (input.menuPressed('right')) this.osel = (this.osel + 1) % n;
    if (input.menuPressed('confirm')) { this.endAction(this.osel); return; }
    if (input.menuPressed('quit') || input.menuPressed('pause')) { this.endAction(2); return; }
    for (let i = 0; i < n; i++) {
      if (p.moved && p.type === 'mouse' && pointInRect(p.x, p.y, END_BTNS[i])) this.osel = i;
      if (p.pressed && pointInRect(p.x, p.y, END_BTNS[i])) { this.osel = i; this.endAction(i); return; }
    }
  }

  // ---------- update ----------
  update(dt) {
    const g = this.game;
    const input = g.input;
    this.t += dt;

    if (input.menuPressed('mute')) g.audio.toggleSound();

    if (this.phase === 'end') {
      this.endT += dt;
      if (this.endT >= END_DELAY) this.updateEnd();
    } else if (input.menuPressed('pause')) {
      this.openPause();
      return;
    }

    // inputs: only while fighting (every step, so presses during hit-pause are buffered)
    if (this.phase === 'fight') {
      this.p1.sample(input);
      if (!this.cpu) this.p2.sample(input);
    } else {
      for (const f of this.fighters) { f.intent.moveX = 0; f.intent.block = false; }
    }

    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.dur) this.banner = null;
    }

    const frozen = this.camera.pause > 0;
    this.camera.update(dt);
    this.hud.update(dt, this.p1, this.p2, null);
    if (frozen) return;

    let wdt = dt;
    if (this.slow > 0) { this.slow -= dt; wdt = dt * 0.35; }

    // round phases
    if (this.phase === 'intro') {
      this.phaseT += dt;
      if (!this.fightSfx && this.phaseT >= 1.0) { this.fightSfx = true; g.audio.play('pickup'); }
      if (this.phaseT >= D.introTime) { this.phase = 'fight'; this.phaseT = 0; }
    } else if (this.phase === 'fight') {
      this.timeLeft -= wdt;
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.endRound('time'); }
    } else if (this.phase === 'ko') {
      this.phaseT += dt;
      if (!this.resolved && this.phaseT >= 0.8) this.resolveRound();
      if (this.phaseT >= D.roundEndDelay) this.nextOrEnd();
    }

    if (this.cpu && this.phase === 'fight') this.p2.think(wdt, { player: this.p1, tokens: this.tokens });

    // fighters turn to face each other (unless mid-attack or stunned)
    for (const f of this.fighters) {
      if (FREE.has(f.state)) {
        const o = f === this.p1 ? this.p2 : this.p1;
        f.facing = o.x >= f.x ? 1 : -1;
      }
    }

    for (const f of this.fighters) f.update(wdt);
    this.combat.update(wdt, this.fighters);
    this.particles.update(wdt);
  }

  // ---------- drawing ----------
  drawHud(ctx) {
    const h = this.hud;
    ctx.save();
    ctx.scale(0.88, 0.88);
    h.panel(ctx, this.p1, 23, 12, false, h.lagP);
    h.panel(ctx, this.p2, 914, 12, true, h.lagT);
    ctx.restore();

    // timer
    const low = this.timeLeft <= 10 && this.phase === 'fight';
    const secs = Math.ceil(this.timeLeft);
    const pulse = low ? 1 + 0.08 * Math.sin(this.t * 14) : 1;
    ctx.save();
    ctx.translate(640, 38);
    ctx.scale(pulse, pulse);
    roundRectPath(ctx, -52, -26, 104, 52, 16);
    ctx.fillStyle = low ? 'rgba(140,20,20,0.85)' : 'rgba(0,0,0,0.55)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = low ? '#ff8a8a' : 'rgba(255,255,255,0.45)';
    ctx.stroke();
    label(ctx, String(secs), 0, 2, 38, 'center', low ? '#ffb3b3' : '#fff6c8');
    ctx.restore();
    label(ctx, 'ROUND ' + this.round, 640, 84, 16, 'center', '#fff6c8');

    // round-win pips
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < this.need; i++) {
        const x = side === 0 ? 560 - i * 26 : 720 + i * 26;
        ctx.beginPath();
        ctx.arc(x, 38, 9, 0, TAU);
        ctx.fillStyle = this.wins[side] > i ? (side === 0 ? P1_COLOR : P2_COLOR) : 'rgba(0,0,0,0.5)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = this.wins[side] > i ? INK : 'rgba(255,255,255,0.45)';
        ctx.stroke();
      }
    }

    // combo counters
    for (let side = 0; side < 2; side++) {
      const f = this.fighters[side];
      if (f.combo >= 2 && f.comboTimer > 0) {
        ctx.save();
        ctx.globalAlpha = clamp(f.comboTimer / 0.35, 0, 1);
        const right = side === 1;
        label(ctx, f.combo + ' HIT COMBO!', right ? 1254 : 26, 136, 28, right ? 'right' : 'left', '#ffd93d');
        ctx.restore();
      }
    }

    if (!this.game.touch.enabled) {
      label(ctx, this.cpu
        ? 'A/D move  \u00B7  W jump  \u00B7  J punch  \u00B7  K kick/throw  \u00B7  L special  \u00B7  S block  \u00B7  P pause'
        : 'P1: A/D W  J K L  S     |     P2: \u2190 \u2192 \u2191  1 2 3  \u2193     |     P pause',
      640, 702, 15, 'center', 'rgba(255,255,255,0.85)');
    }
  }

  render(ctx) {
    const cam = this.camera;
    const theme = CONFIG.theme;
    const font = theme.font;

    ctx.save();
    ctx.translate(cam.x, cam.y);
    this.bg.draw(ctx, (this.p1.x + this.p2.x) / 2, this.t);
    this.p2.render(ctx);
    this.p1.render(ctx);
    marker(ctx, this.p1, 'P1', P1_COLOR, this.t);
    marker(ctx, this.p2, this.cpu ? 'CPU' : 'P2', P2_COLOR, this.t);
    this.projectiles.render(ctx);
    this.particles.render(ctx);
    ctx.restore();

    this.drawHud(ctx);

    // intro: ROUND n, then FIGHT!
    if (this.phase === 'intro') {
      if (this.phaseT < 1.0) {
        const final = this.wins[0] === this.need - 1 && this.wins[1] === this.need - 1;
        const k = easeOutBack(clamp(this.phaseT / 0.3, 0, 1));
        const a = this.phaseT < 0.85 ? 1 : clamp((1.0 - this.phaseT) / 0.15, 0, 1);
        bigText(ctx, final ? 'FINAL ROUND' : 'ROUND ' + this.round, 290, final ? 96 : 120, '#ffd93d', a, 0.4 + 0.6 * k);
        label(ctx, this.p1.name + '   VS   ' + this.p2.name, 640, 380, 32, 'center', '#fff');
      } else {
        const k = easeOutBack(clamp((this.phaseT - 1.0) / 0.25, 0, 1));
        const a = clamp((D.introTime - this.phaseT) / 0.2, 0, 1);
        bigText(ctx, 'FIGHT!', 290, 140, '#ff6b6b', a, 0.4 + 0.6 * k);
      }
    }

    // banner (K.O.!, TIME!, winner)
    if (this.banner) {
      const b = this.banner;
      const k = easeOutBack(clamp(b.t / 0.3, 0, 1));
      const a = clamp((b.dur - b.t) / 0.3, 0, 1);
      bigText(ctx, b.text, 290, 120, b.color, a, 0.4 + 0.6 * k);
      if (b.sub) label(ctx, b.sub, 640, 372, 40, 'center', '#fff');
    }

    if (this.phase === 'end') this.drawEnd(ctx, font);
  }

  drawEnd(ctx, font) {
    const theme = CONFIG.theme;
    const k = clamp(this.endT / 0.4, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,' + 0.62 * k + ')';
    ctx.fillRect(0, 0, 1280, 720);

    const px = 240, py = 50, pw = 800, ph = 500;
    roundRectPath(ctx, px + 5, py + 8, pw, ph, 22);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();
    roundRectPath(ctx, px, py, pw, ph, 22);
    ctx.fillStyle = theme.paper;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.stroke();

    const win = this.fighters[this.winnerIdx];
    ctx.save();
    ctx.translate(640, py + 62);
    const kk = easeOutBack(clamp(this.endT / 0.5, 0, 1));
    ctx.scale(0.5 + 0.5 * kk, 0.5 + 0.5 * kk);
    ctx.font = '900 52px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#b4472f';
    let txt = win.name.toUpperCase() + ' WINS!';
    while (ctx.measureText(txt).width > pw - 80 && txt.length > 4) txt = txt.slice(0, -1);
    ctx.fillText(txt, 0, 0);
    ctx.restore();

    // portraits and score
    for (let side = 0; side < 2; side++) {
      const f = this.fighters[side];
      const cx = side === 0 ? 400 : 880;
      const cy = py + 200;
      const winner = side === this.winnerIdx;
      ctx.beginPath();
      ctx.arc(cx, cy, 78, 0, TAU);
      ctx.fillStyle = winner ? '#ffd93d' : '#bdb5a0';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 68, 0, TAU);
      ctx.clip();
      ctx.globalAlpha = winner ? 1 : 0.6;
      ctx.drawImage(f.ch.face, cx - 68, cy - 68, 136, 136);
      ctx.restore();
      ctx.font = '900 26px ' + font;
      ctx.textAlign = 'center';
      ctx.fillStyle = INK;
      ctx.fillText(f.name, cx, cy + 108);
      ctx.font = '700 18px ' + font;
      ctx.fillStyle = '#6b4a2b';
      ctx.fillText(side === 0 ? 'Player 1' : this.cpu ? 'Computer' : 'Player 2', cx, cy + 136);
    }
    ctx.font = '900 80px ' + font;
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.fillText(this.wins[0] + ' - ' + this.wins[1], 640, py + 196);

    ctx.font = '700 22px ' + font;
    ctx.fillStyle = '#4a3320';
    ctx.fillText('Rounds played: ' + this.round + '   \u00B7   Best combo: ' + this.p1.maxCombo + ' vs ' + this.p2.maxCombo, 640, py + 430);

    ctx.globalAlpha = this.endT >= END_DELAY ? 1 : 0.55;
    for (let i = 0; i < END_BTNS.length; i++) {
      const b = END_BTNS[i];
      const selected = i === this.osel;
      roundRectPath(ctx, b.x + 3, b.y + 5, b.w, b.h, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fill();
      roundRectPath(ctx, b.x, b.y, b.w, b.h, 14);
      ctx.fillStyle = selected ? theme.yellow : theme.paper;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.font = '900 28px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = INK;
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    }
    ctx.globalAlpha = 1;
  }
}
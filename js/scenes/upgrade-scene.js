// upgrade-scene.js - overlay shown after each wave: pick 1 of 3 random upgrades (+HP, +damage, +speed,
// +special charge, heal). After a boss you get a second pick (params.bonus = true).
// Controls: Left/Right + Enter, mouse hover/click, or tap a card.
// Closes with scenes.pop({ key }); the game scene applies the upgrade and starts the next wave.
// Imports: Scene, CONFIG, utils. Exports: UpgradeScene.

import { Scene } from '../core/scene-manager.js';
import { CONFIG } from '../config.js';
import { roundRectPath, pointInRect, shuffle, clamp, easeOutBack, wrapText } from '../utils.js';

const TAU = Math.PI * 2;
const INK = CONFIG.theme.ink;
const CARD_W = 340, CARD_H = 350, CARD_GAP = 30, CARD_Y = 190;
const INPUT_DELAY = 0.45;

const COLORS = { hp: '#ff6b6b', damage: '#ffb347', speed: '#4aa3ff', special: '#ffd93d', heal: '#6ee7a8' };

const DESC = {
  hp: (u) => '+' + u.amount + ' max HP, and heal that much right now.',
  damage: (u) => '+' + Math.round(u.amount * 100) + '% damage on every hit.',
  speed: (u) => '+' + Math.round(u.amount * 100) + '% movement speed.',
  special: (u) => 'Fills ' + u.amount + '% of your special bar and it charges ' + Math.round(u.gainBonus * 100) + '% faster.',
  heal: (u) => 'Restore ' + Math.round(u.amount * 100) + '% of your max HP.',
};

// Simple vector icons (s = half size), drawn centred on (0, 0)
function drawIcon(ctx, key, s) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  if (key === 'hp') {
    ctx.moveTo(0, s * 0.85);
    ctx.bezierCurveTo(-s * 1.3, s * 0.1, -s * 0.9, -s * 0.9, 0, -s * 0.3);
    ctx.bezierCurveTo(s * 0.9, -s * 0.9, s * 1.3, s * 0.1, 0, s * 0.85);
    ctx.closePath();
  } else if (key === 'damage') {
    for (let i = 0; i < 16; i++) {
      const r = i % 2 === 0 ? s : s * 0.55;
      const a = (i / 16) * TAU - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
  } else if (key === 'speed') {
    ctx.moveTo(-s * 0.9, -s * 0.7); ctx.lineTo(-s * 0.1, 0); ctx.lineTo(-s * 0.9, s * 0.7);
    ctx.lineTo(-s * 0.5, s * 0.7); ctx.lineTo(s * 0.3, 0); ctx.lineTo(-s * 0.5, -s * 0.7);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(s * 0.1, -s * 0.7); ctx.lineTo(s * 0.9, 0); ctx.lineTo(s * 0.1, s * 0.7);
    ctx.lineTo(s * 0.5, s * 0.7); ctx.lineTo(s * 1.0, 0); ctx.lineTo(s * 0.5, -s * 0.7);
    ctx.closePath();
  } else if (key === 'special') {
    ctx.moveTo(s * 0.25, -s); ctx.lineTo(-s * 0.65, s * 0.1); ctx.lineTo(-s * 0.05, s * 0.1);
    ctx.lineTo(-s * 0.3, s); ctx.lineTo(s * 0.7, -s * 0.2); ctx.lineTo(s * 0.1, -s * 0.2);
    ctx.closePath();
  } else { // heal: plus sign
    const t = s * 0.34;
    ctx.moveTo(-t, -s); ctx.lineTo(t, -s); ctx.lineTo(t, -t); ctx.lineTo(s, -t);
    ctx.lineTo(s, t); ctx.lineTo(t, t); ctx.lineTo(t, s); ctx.lineTo(-t, s);
    ctx.lineTo(-t, t); ctx.lineTo(-s, t); ctx.lineTo(-s, -t); ctx.lineTo(-t, -t);
    ctx.closePath();
  }
  ctx.stroke();
  ctx.fill();
}

export class UpgradeScene extends Scene {
  constructor(game) {
    super(game);
    this.overlay = true; // the arena underneath stays visible
  }

  enter(params) {
    const n = CONFIG.waves.upgradeChoices;
    this.params = params || {};
    this.keys = shuffle(Object.keys(CONFIG.waves.upgrades)).slice(0, n);
    const total = n * CARD_W + (n - 1) * CARD_GAP;
    const x0 = (1280 - total) / 2;
    this.rects = this.keys.map((_, i) => ({ x: x0 + i * (CARD_W + CARD_GAP), y: CARD_Y, w: CARD_W, h: CARD_H }));
    this.sel = Math.floor(n / 2);
    this.t = 0;
    this.chosen = false;
    this.game.touch.setVisible(false);
  }

  choose(i) {
    if (this.chosen) return;
    this.chosen = true;
    this.game.audio.play('ui');
    this.game.scenes.pop({ key: this.keys[i] });
  }

  update(dt) {
    this.t += dt;
    const input = this.game.input;
    const p = input.pointer;
    if (this.t < INPUT_DELAY || this.chosen) return;

    const n = this.keys.length;
    if (input.menuPressed('left')) this.sel = (this.sel + n - 1) % n;
    if (input.menuPressed('right')) this.sel = (this.sel + 1) % n;
    if (input.menuPressed('confirm')) { this.choose(this.sel); return; }

    for (let i = 0; i < n; i++) {
      if (p.moved && p.type === 'mouse' && pointInRect(p.x, p.y, this.rects[i])) this.sel = i;
      if (p.pressed && pointInRect(p.x, p.y, this.rects[i])) { this.sel = i; this.choose(i); return; }
    }
  }

  render(ctx) {
    const theme = CONFIG.theme;
    const font = theme.font;
    const bonus = !!this.params.bonus;
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(0, 0, 1280, 720);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '900 58px ' + font;
    ctx.lineWidth = 12;
    ctx.strokeStyle = INK;
    const title = bonus ? 'BOSS REWARD!' : 'WAVE ' + (this.params.wave || '') + ' COMPLETE!';
    ctx.strokeText(title, 640, 78);
    ctx.fillStyle = bonus ? '#ff9f43' : theme.yellow;
    ctx.fillText(title, 640, 78);
    ctx.font = '700 28px ' + font;
    ctx.fillStyle = '#fff';
    ctx.fillText(bonus ? 'Pick a bonus upgrade' : 'Choose an upgrade', 640, 136);

    for (let i = 0; i < this.keys.length; i++) {
      const key = this.keys[i];
      const u = CONFIG.waves.upgrades[key];
      const r = this.rects[i];
      const k = easeOutBack(clamp((this.t - i * 0.1) / 0.35, 0, 1));
      const selected = i === this.sel;
      const lift = selected ? -10 : 0;
      const col = COLORS[key] || '#fff';

      ctx.save();
      ctx.globalAlpha = clamp(k, 0, 1);
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2 + (1 - k) * 80 + lift);
      ctx.scale(selected ? 1.04 : 1, selected ? 1.04 : 1);

      roundRectPath(ctx, -r.w / 2 + 5, -r.h / 2 + 8, r.w, r.h, 22);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fill();
      roundRectPath(ctx, -r.w / 2, -r.h / 2, r.w, r.h, 22);
      ctx.fillStyle = selected ? '#fff8dc' : theme.paper;
      ctx.fill();
      ctx.lineWidth = selected ? 8 : 6;
      ctx.strokeStyle = selected ? theme.yellow : INK;
      ctx.stroke();
      if (selected) {
        roundRectPath(ctx, -r.w / 2, -r.h / 2, r.w, r.h, 22);
        ctx.lineWidth = 3;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }

      // icon medallion
      ctx.beginPath();
      ctx.arc(0, -r.h / 2 + 96, 62, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.save();
      ctx.translate(0, -r.h / 2 + 96);
      drawIcon(ctx, key, 34);
      ctx.restore();

      ctx.font = '900 38px ' + font;
      ctx.fillStyle = INK;
      ctx.fillText(u.label, 0, -r.h / 2 + 206);

      ctx.font = '700 21px ' + font;
      ctx.fillStyle = '#4a3320';
      const lines = wrapText(ctx, DESC[key](u), r.w - 50).slice(0, 4);
      for (let j = 0; j < lines.length; j++) ctx.fillText(lines[j], 0, -r.h / 2 + 252 + j * 27);
      ctx.restore();
    }

    ctx.globalAlpha = 1;
    ctx.font = '700 20px ' + font;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.textAlign = 'center';
    ctx.fillText(this.game.touch.enabled ? 'Tap a card to choose' : 'Left / Right to browse  \u00B7  Enter to choose  \u00B7  or click a card', 640, 600);
  }
}
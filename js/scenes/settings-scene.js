// settings-scene.js - Settings screen (canvas-drawn): sound, music, difficulty, boss picker (random or a specific
// classmate), clear high scores, back. Everything is saved to localStorage.
// Controls: Up/Down choose, Left/Right change, Enter toggles, Esc back, mouse (click = next, left half of the
// value = previous) or tap. Imports: Scene, CONFIG, utils. Exports: SettingsScene.

import { Scene } from '../core/scene-manager.js';
import { CONFIG } from '../config.js';
import { roundRectPath, pointInRect, clamp } from '../utils.js';

const INK = CONFIG.theme.ink;
const TAU = Math.PI * 2;
const ROWS = [
  { id: 'sound', label: 'Sound effects' },
  { id: 'music', label: 'Music' },
  { id: 'difficulty', label: 'Difficulty' },
  { id: 'boss', label: 'Boss (Survival)' },
  { id: 'scores', label: 'High scores' },
  { id: 'back', label: 'Back to menu' },
];
const RX = 240, RW = 800, RH = 64, RY = 140, RG = 14;
const VX0 = 640, VX1 = 1016, VMID = (VX0 + VX1) / 2;
const LEVELS = ['easy', 'normal', 'hard'];
const LEVEL_COLORS = { easy: '#4cd964', normal: '#ffcc00', hard: '#ff6b6b' };

export class SettingsScene extends Scene {
  enter() {
    this.sel = 0;
    this.t = 0;
    this.armed = false;
    this.toast = null;
    this.rects = ROWS.map((_, i) => ({ x: RX, y: RY + i * (RH + RG), w: RW, h: RH }));
    this.game.touch.setVisible(false);
  }

  save() { this.game.storage.saveSettings(this.game.settings); }

  bossIndex(list) {
    const s = this.game.settings;
    if (s.bossMode !== 'specific') return 0;
    const i = list.indexOf(s.bossId);
    return i < 0 ? 0 : i;
  }

  change(i, dir) {
    const g = this.game;
    const s = g.settings;
    const id = ROWS[i].id;
    g.audio.play('ui');
    if (id === 'sound') g.audio.toggleSound();
    else if (id === 'music') g.audio.toggleMusic();
    else if (id === 'difficulty') {
      const k = Math.max(0, LEVELS.indexOf(s.difficulty));
      s.difficulty = LEVELS[(k + dir + LEVELS.length) % LEVELS.length];
      this.save();
    } else if (id === 'boss') {
      const list = [null, ...g.roster.map((c) => c.id)];
      const k = (this.bossIndex(list) + dir + list.length) % list.length;
      if (list[k] === null) { s.bossMode = 'random'; s.bossId = null; }
      else { s.bossMode = 'specific'; s.bossId = list[k]; }
      this.save();
    }
  }

  activate(i, px) {
    const g = this.game;
    const id = ROWS[i].id;
    if (id === 'back') { g.audio.play('ui'); g.scenes.go('menu'); return; }
    if (id === 'scores') {
      g.audio.play('ui');
      if (!this.armed) { this.armed = true; return; }
      g.storage.removeKey('highScores');
      this.armed = false;
      this.toast = { text: 'High scores cleared', t: 2 };
      return;
    }
    const dir = px !== undefined && px >= VX0 && px < VMID && (id === 'difficulty' || id === 'boss') ? -1 : 1;
    this.change(i, dir);
  }

  update(dt) {
    this.t += dt;
    const input = this.game.input;
    const p = input.pointer;
    const n = ROWS.length;

    if (this.toast) { this.toast.t -= dt; if (this.toast.t <= 0) this.toast = null; }
    if (input.menuPressed('mute')) this.game.audio.toggleSound();

    if (input.menuPressed('up')) this.sel = (this.sel + n - 1) % n;
    if (input.menuPressed('down')) this.sel = (this.sel + 1) % n;
    if (input.menuPressed('left')) this.change(this.sel, -1);
    if (input.menuPressed('right')) this.change(this.sel, 1);
    if (input.menuPressed('confirm')) this.activate(this.sel);
    if (input.menuPressed('back') || input.menuPressed('quit')) { this.game.scenes.go('menu'); return; }
    if (ROWS[this.sel].id !== 'scores') this.armed = false;

    for (let i = 0; i < n; i++) {
      if (p.moved && p.type === 'mouse' && pointInRect(p.x, p.y, this.rects[i])) this.sel = i;
      if (this.t > 0.15 && p.pressed && pointInRect(p.x, p.y, this.rects[i])) {
        this.sel = i;
        this.activate(i, p.x);
        return;
      }
    }
  }

  arrow(ctx, x, y, dir) {
    ctx.beginPath();
    ctx.moveTo(x + dir * 9, y - 11);
    ctx.lineTo(x - dir * 7, y);
    ctx.lineTo(x + dir * 9, y + 11);
    ctx.closePath();
    ctx.fillStyle = INK;
    ctx.fill();
  }

  pill(ctx, text, cx, cy, color) {
    ctx.font = '900 26px ' + CONFIG.theme.font;
    const w = ctx.measureText(text).width + 40;
    roundRectPath(ctx, cx - w / 2, cy - 20, w, 40, 20);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, cy + 1);
  }

  render(ctx) {
    const W = 1280, H = 720;
    const theme = CONFIG.theme;
    const font = theme.font;
    const g = this.game;

    // chalkboard + frame
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, theme.board[0]);
    gr.addColorStop(1, theme.board[1]);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
    ctx.lineWidth = 24;
    ctx.strokeStyle = '#7a4a24';
    ctx.strokeRect(12, 12, W - 24, H - 24);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#a9713a';
    ctx.strokeRect(25, 25, W - 50, H - 50);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '900 64px ' + font;
    ctx.lineWidth = 12;
    ctx.strokeStyle = INK;
    ctx.strokeText('SETTINGS', 640, 86);
    ctx.fillStyle = theme.yellow;
    ctx.fillText('SETTINGS', 640, 86);

    const s = g.settings;
    for (let i = 0; i < ROWS.length; i++) {
      const r = this.rects[i];
      const id = ROWS[i].id;
      const selected = i === this.sel;
      const cy = r.y + r.h / 2;

      roundRectPath(ctx, r.x + 4, r.y + 6, r.w, r.h, 16);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fill();
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 16);
      ctx.fillStyle = selected ? theme.yellow : 'rgba(247,241,220,0.92)';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.stroke();

      ctx.font = '900 30px ' + font;
      ctx.textAlign = 'left';
      ctx.fillStyle = INK;
      ctx.fillText(ROWS[i].label, r.x + 28, cy + 1);

      const cx = (VX0 + VX1) / 2;
      if (id === 'sound' || id === 'music') {
        const on = id === 'sound' ? g.audio.enabled : g.audio.musicEnabled;
        this.pill(ctx, on ? 'ON' : 'OFF', cx, cy, on ? '#6ee7a8' : '#ff9f9f');
      } else if (id === 'difficulty') {
        const lv = LEVELS.includes(s.difficulty) ? s.difficulty : 'normal';
        this.arrow(ctx, VX0 + 6, cy, -1);
        this.arrow(ctx, VX1 - 6, cy, 1);
        this.pill(ctx, lv.toUpperCase(), cx, cy, LEVEL_COLORS[lv]);
      } else if (id === 'boss') {
        const ch = s.bossMode === 'specific' ? g.roster.find((c) => c.id === s.bossId) : null;
        this.arrow(ctx, VX0 + 6, cy, -1);
        this.arrow(ctx, VX1 - 6, cy, 1);
        if (ch) {
          ctx.beginPath();
          ctx.arc(cx - 70, cy, 26, 0, TAU);
          ctx.fillStyle = ch.color;
          ctx.fill();
          ctx.lineWidth = 4;
          ctx.strokeStyle = INK;
          ctx.stroke();
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx - 70, cy, 22, 0, TAU);
          ctx.clip();
          ctx.drawImage(ch.face, cx - 92, cy - 22, 44, 44);
          ctx.restore();
          ctx.font = '900 26px ' + font;
          ctx.textAlign = 'left';
          ctx.fillStyle = INK;
          ctx.fillText(ch.name, cx - 36, cy + 1);
        } else {
          ctx.font = '900 26px ' + font;
          ctx.textAlign = 'center';
          ctx.fillStyle = INK;
          ctx.fillText('Random classmate', cx, cy + 1);
        }
      } else if (id === 'scores') {
        ctx.font = '900 24px ' + font;
        ctx.textAlign = 'center';
        ctx.fillStyle = this.armed ? '#b4472f' : INK;
        const n = g.storage.getHighScores().length;
        ctx.fillText(this.armed ? 'Press again to confirm!' : n + ' saved \u00B7 clear?', cx, cy + 1);
      }
    }

    ctx.font = '700 18px ' + font;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(247,241,220,0.7)';
    ctx.fillText(
      g.touch.enabled ? 'Tap a row to change it  \u00B7  tap the left half of a value to go back'
        : 'Up / Down choose  \u00B7  Left / Right change  \u00B7  Enter toggle  \u00B7  Esc back',
      640, 672
    );

    if (this.toast) {
      ctx.globalAlpha = clamp(this.toast.t / 0.5, 0, 1);
      ctx.font = '900 24px ' + font;
      const tw = ctx.measureText(this.toast.text).width + 48;
      roundRectPath(ctx, 640 - tw / 2, 620, tw, 46, 14);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.fillStyle = theme.yellow;
      ctx.fillText(this.toast.text, 640, 644);
      ctx.globalAlpha = 1;
    }
  }
}
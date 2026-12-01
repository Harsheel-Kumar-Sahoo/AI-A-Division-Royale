// gameover-scene.js - end-of-run screen: wave reached, kills, best combo, time survived, and the top-5 local
// high scores (your run highlighted). Buttons: Retry (same fighter), Change Fighter, Menu.
// Controls: Left/Right + Enter, mouse, or tap. Params: { fighterId, character, wave, kills, maxCombo, time, rank }.
// Imports: Scene, CONFIG, utils. Exports: GameOverScene.

import { Scene } from '../core/scene-manager.js';
import { CONFIG } from '../config.js';
import { roundRectPath, pointInRect, formatTime, clamp, easeOutBack } from '../utils.js';

const INK = CONFIG.theme.ink;
const BUTTONS = [
  { x: 130, y: 612, w: 300, h: 60, label: 'Retry' },
  { x: 490, y: 612, w: 300, h: 60, label: 'Change Fighter' },
  { x: 850, y: 612, w: 300, h: 60, label: 'Menu' },
];
const INPUT_DELAY = 0.7;

function panel(ctx, x, y, w, h) {
  roundRectPath(ctx, x + 5, y + 8, w, h, 22);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fill();
  roundRectPath(ctx, x, y, w, h, 22);
  ctx.fillStyle = CONFIG.theme.paper;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

export class GameOverScene extends Scene {
  enter(params) {
    this.p = params || {};
    this.t = 0;
    this.sel = 0;
    this.scores = this.game.storage.getHighScores();
    this.game.touch.setVisible(false);
  }

  activate(i) {
    const g = this.game;
    g.audio.play('ui');
    if (i === 0) g.scenes.go('game', { mode: 'survival', fighterId: this.p.fighterId });
    else if (i === 1) g.scenes.go('select', { mode: 'survival' });
    else g.scenes.go('menu');
  }

  update(dt) {
    this.t += dt;
    const input = this.game.input;
    const p = input.pointer;
    if (input.menuPressed('mute')) this.game.audio.toggleSound();
    if (this.t < INPUT_DELAY) return;

    const n = BUTTONS.length;
    if (input.menuPressed('left')) this.sel = (this.sel + n - 1) % n;
    if (input.menuPressed('right')) this.sel = (this.sel + 1) % n;
    if (input.menuPressed('confirm')) { this.activate(this.sel); return; }
    if (input.menuPressed('back') || input.menuPressed('quit')) { this.activate(2); return; }

    for (let i = 0; i < n; i++) {
      if (p.moved && p.type === 'mouse' && pointInRect(p.x, p.y, BUTTONS[i])) this.sel = i;
      if (p.pressed && pointInRect(p.x, p.y, BUTTONS[i])) { this.sel = i; this.activate(i); return; }
    }
  }

  render(ctx) {
    const W = 1280, H = 720;
    const theme = CONFIG.theme;
    const font = theme.font;
    const p = this.p;

    // chalkboard backdrop + wooden frame
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, theme.board[0]);
    g.addColorStop(1, theme.board[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.lineWidth = 24;
    ctx.strokeStyle = '#7a4a24';
    ctx.strokeRect(12, 12, W - 24, H - 24);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#a9713a';
    ctx.strokeRect(25, 25, W - 50, H - 50);

    const k = easeOutBack(clamp(this.t / 0.5, 0, 1));

    // ---- left: this run ----
    panel(ctx, 60, 60, 560, 520);
    ctx.save();
    ctx.translate(340, 130);
    ctx.scale(0.5 + 0.5 * k, 0.5 + 0.5 * k);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 66px ' + font;
    ctx.fillStyle = '#b4472f';
    ctx.fillText('GHEE KHATAM', 0, 0);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 26px ' + font;
    ctx.fillStyle = INK;
    ctx.fillText((p.character || 'You') + ' fell on wave ' + p.wave, 340, 200);

    if (p.rank === 0) {
      ctx.font = '900 30px ' + font;
      ctx.fillStyle = '#d98b00';
      ctx.fillText('NEW HIGH SCORE!', 340, 244);
    } else if (p.rank > 0) {
      ctx.font = '900 26px ' + font;
      ctx.fillStyle = '#d98b00';
      ctx.fillText('Top 5! Rank #' + (p.rank + 1), 340, 244);
    }

    const rows = [
      ['Wave reached', String(p.wave)],
      ['Enemies floored', String(p.kills)],
      ['Best combo', String(p.maxCombo)],
      ['Time survived', formatTime(p.time)],
    ];
    for (let i = 0; i < rows.length; i++) {
      const y = 312 + i * 58;
      roundRectPath(ctx, 100, y - 24, 480, 48, 12);
      ctx.fillStyle = 'rgba(43,27,14,0.08)';
      ctx.fill();
      ctx.font = '700 24px ' + font;
      ctx.textAlign = 'left';
      ctx.fillStyle = INK;
      ctx.fillText(rows[i][0], 120, y);
      ctx.font = '900 30px ' + font;
      ctx.textAlign = 'right';
      ctx.fillText(rows[i][1], 560, y);
    }

    // ---- right: top 5 ----
    panel(ctx, 660, 60, 560, 520);
    ctx.textAlign = 'center';
    ctx.font = '900 38px ' + font;
    ctx.fillStyle = INK;
    ctx.fillText('TOP 5', 940, 108);

    if (!this.scores.length) {
      ctx.font = '700 22px ' + font;
      ctx.fillStyle = '#6b4a2b';
      ctx.fillText('No scores yet', 940, 300);
    }
    for (let i = 0; i < this.scores.length; i++) {
      const s = this.scores[i];
      const y = 176 + i * 78;
      const mine = i === p.rank;
      roundRectPath(ctx, 684, y - 32, 512, 64, 14);
      ctx.fillStyle = mine ? theme.yellow : 'rgba(43,27,14,0.08)';
      ctx.fill();
      if (mine) {
        ctx.lineWidth = 4;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
      ctx.textBaseline = 'middle';
      ctx.fillStyle = INK;
      ctx.textAlign = 'left';
      ctx.font = '900 30px ' + font;
      ctx.fillText('#' + (i + 1), 702, y);
      ctx.font = '900 24px ' + font;
      ctx.fillText(String(s.character || '?'), 770, y - 12);
      ctx.font = '700 18px ' + font;
      ctx.fillStyle = '#4a3320';
      ctx.fillText('Combo x' + (s.maxCombo || 0), 770, y + 14);
      ctx.textAlign = 'right';
      ctx.font = '900 24px ' + font;
      ctx.fillStyle = INK;
      ctx.fillText('Wave ' + s.wave, 1176, y - 12);
      ctx.font = '700 18px ' + font;
      ctx.fillStyle = '#4a3320';
      ctx.fillText(s.kills + ' KOs  \u00B7  ' + formatTime(s.time), 1176, y + 14);
    }

    // ---- buttons ----
    ctx.globalAlpha = this.t >= INPUT_DELAY ? 1 : 0.55;
    for (let i = 0; i < BUTTONS.length; i++) {
      const b = BUTTONS[i];
      const selected = i === this.sel;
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
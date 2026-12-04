// pause-scene.js - pause overlay shared by Survival and Duel: Resume, (Restart), Sound, Music, Quit to Menu.
// Params: { restart?: { scene, params, label? } }. Closes with scenes.pop({ pause: true, action: 'resume' });
// Restart and Quit switch scenes directly. Controls: Up/Down + Enter, mouse, tap, P / Esc to resume, Q to quit.
// Imports: Scene, CONFIG, utils. Exports: PauseScene.

import { Scene } from '../core/scene-manager.js';
import { CONFIG } from '../config.js';
import { roundRectPath, pointInRect } from '../utils.js';

const ITEM_W = 320, ITEM_H = 58, ITEM_GAP = 14;

export class PauseScene extends Scene {
  constructor(game) {
    super(game);
    this.overlay = true; // the arena underneath stays visible
  }

  enter(params) {
    this.p = params || {};
    this.items = ['resume'];
    if (this.p.restart) this.items.push('restart');
    this.items.push('sound', 'music', 'quit');
    const n = this.items.length;
    const ph = 150 + n * (ITEM_H + ITEM_GAP) + 36;
    this.panel = { x: 430, y: Math.round((720 - ph) / 2), w: 420, h: ph };
    this.rects = this.items.map((_, i) => ({
      x: 640 - ITEM_W / 2,
      y: this.panel.y + 100 + i * (ITEM_H + ITEM_GAP),
      w: ITEM_W,
      h: ITEM_H,
    }));
    this.sel = 0;
    this.t = 0;
    this.game.touch.setVisible(false); // the touch layer would swallow taps meant for the menu buttons
    this.game.audio.setDuck(true);
  }

  exit() { this.game.audio.setDuck(false); }

  label(id) {
    const a = this.game.audio;
    if (id === 'resume') return 'Resume';
    if (id === 'restart') return this.p.restart.label || 'Restart';
    if (id === 'sound') return 'Sound: ' + (a.enabled ? 'ON' : 'OFF');
    if (id === 'music') return 'Music: ' + (a.musicEnabled ? 'ON' : 'OFF');
    return 'Quit to Menu';
  }

  act(i) {
    const g = this.game;
    const id = this.items[i];
    g.audio.play('ui');
    if (id === 'resume') g.scenes.pop({ pause: true, action: 'resume' });
    else if (id === 'restart') g.scenes.go(this.p.restart.scene, this.p.restart.params);
    else if (id === 'sound') g.audio.toggleSound();
    else if (id === 'music') g.audio.toggleMusic();
    else g.scenes.go('menu');
  }

  update(dt) {
    this.t += dt;
    const input = this.game.input;
    const p = input.pointer;
    const n = this.items.length;

    if (input.menuPressed('pause')) { this.act(0); return; }
    if (input.menuPressed('quit')) { this.game.scenes.go('menu'); return; }
    if (input.menuPressed('mute')) this.game.audio.toggleSound();
    if (input.menuPressed('up')) this.sel = (this.sel + n - 1) % n;
    if (input.menuPressed('down')) this.sel = (this.sel + 1) % n;
    if (input.menuPressed('confirm')) { this.act(this.sel); return; }

    for (let i = 0; i < n; i++) {
      if (p.moved && p.type === 'mouse' && pointInRect(p.x, p.y, this.rects[i])) this.sel = i;
      if (this.t > 0.15 && p.pressed && pointInRect(p.x, p.y, this.rects[i])) { this.sel = i; this.act(i); return; }
    }
  }

  render(ctx) {
    const theme = CONFIG.theme;
    const pn = this.panel;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, 1280, 720);

    roundRectPath(ctx, pn.x + 5, pn.y + 8, pn.w, pn.h, 22);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();
    roundRectPath(ctx, pn.x, pn.y, pn.w, pn.h, 22);
    ctx.fillStyle = theme.paper;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = theme.ink;
    ctx.stroke();

    ctx.font = '900 46px ' + theme.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.ink;
    ctx.fillText('PAUSED', 640, pn.y + 56);

    for (let i = 0; i < this.items.length; i++) {
      const r = this.rects[i];
      const selected = i === this.sel;
      roundRectPath(ctx, r.x + 3, r.y + 5, r.w, r.h, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fill();
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 14);
      ctx.fillStyle = selected ? theme.yellow : theme.paper;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = theme.ink;
      ctx.stroke();
      ctx.font = '900 28px ' + theme.font;
      ctx.fillStyle = theme.ink;
      ctx.fillText(this.label(this.items[i]), 640, r.y + r.h / 2 + 1);
    }

    ctx.font = '700 16px ' + theme.font;
    ctx.fillStyle = 'rgba(43,27,14,0.65)';
    ctx.fillText('P / Esc resume  \u00B7  Q quit  \u00B7  M sound', 640, pn.y + pn.h - 24);
  }
}
// menu-scene.js - the main menu (canvas-drawn): animated chalkboard, title, selectable options,
// two animated fighters from the roster on the sides, a How to Play panel, and "coming soon" toasts.
// Controls: Up/Down + Enter/Space, mouse hover/click, or tap.
// Imports: Scene, utils, SpriteAnimator, drawCharacter. Exports: MenuScene.

import { Scene } from '../core/scene-manager.js';
import { roundRectPath, pointInRect, mulberry32, easeOutBack, clamp, wrapText, rand, pick, shuffle } from '../utils.js';
import { SpriteAnimator } from '../systems/sprite-animator.js';
import { drawCharacter } from '../systems/draw-character.js';

// go = scene to open (with params). Items whose scene is not registered yet show "SOON".
const ITEMS = [
  { id: 'survival', label: 'Play Survival',     hint: 'Endless waves of classmates. Every 5th wave is a BOSS!', go: 'select', params: { mode: 'survival' } },
  { id: 'duel',     label: 'Play Duel',         hint: 'Local 2-player showdown. Best of 3 rounds.',             go: 'duel',   stage: 6 },
  { id: 'fighters', label: 'Meet the Fighters', hint: 'See every classmate and what they can do.',              go: 'select', params: { mode: 'gallery' } },
  { id: 'howto',    label: 'How to Play',       hint: 'Controls and tips.' },
  { id: 'settings', label: 'Settings',          hint: 'Sound, difficulty and boss picker.',                     go: 'settings', stage: 6 },
];

const HOWTO_ROWS = [
  ['Goal',            'Survive endless waves of classmates. Every 5th wave a BOSS arrives. Pick an upgrade after each wave.'],
  ['Player 1',        'A / D move \u00B7 W jump \u00B7 J punch \u00B7 K kick or throw \u00B7 L special \u00B7 S block'],
  ['Player 2 (Duel)', 'Left / Right move \u00B7 Up jump \u00B7 1 punch \u00B7 2 kick \u00B7 3 special \u00B7 Down block'],
  ['Touch',           'Left stick to move, buttons on the right. Multi-touch works.'],
  ['Gamepad',         'Stick / D-pad move \u00B7 A jump \u00B7 X punch \u00B7 Y kick \u00B7 B special \u00B7 bumpers block'],
  ['Combos',          'Chain hits for bonus damage. Your special meter fills when you hit and when you get hit.'],
  ['Pickups',         'Samosa or apple heal \u00B7 energy drink = speed \u00B7 notebook = damage \u00B7 shield blocks hits.'],
  ['Fighters',        'Your classmates are the fighters. Pick one on the select screen and see what each class can do.'],
];

const ITEM_W = 480;
const ITEM_H = 62;
const ITEM_GAP = 14;
const ITEM_TOP = 245;
const DECO_MOVES = ['punch', 'kick', 'special', 'jump', 'throw', 'block'];

function drawComicText(ctx, text, x, y, size, fill, stroke, lineWidth, font) {
  ctx.font = '900 ' + size + 'px ' + font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.strokeText(text, x + 5, y + 7);
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

export class MenuScene extends Scene {
  enter() {
    this.t = 0;
    this.sel = 0;
    this.showHowTo = false;
    this.toast = null;
    this.pop = ITEMS.map(() => 0); // per-item "selected" animation 0..1
    this.rects = ITEMS.map((_, i) => ({
      x: (1280 - ITEM_W) / 2,
      y: ITEM_TOP + i * (ITEM_H + ITEM_GAP),
      w: ITEM_W,
      h: ITEM_H,
    }));

    const rng = mulberry32(7);
    const types = ['star', 'plane', 'pencil', 'circle'];
    this.doodles = [];
    for (let i = 0; i < 18; i++) {
      this.doodles.push({
        type: types[i % types.length],
        x: rng() * 1280, y: rng() * 720,
        vx: 8 + rng() * 22, size: 14 + rng() * 22,
        rot: rng() * Math.PI * 2, spin: (rng() - 0.5) * 0.6,
        f: 0.5 + rng(), p: rng() * 6,
      });
    }

    // two roster fighters on the sides
    const order = shuffle(this.game.roster.map((_, i) => i));
    this.slots = [
      { x: 190, facing: 1, idx: order[0], an: new SpriteAnimator(), t: rand(0.8, 1.8), busy: false, moves: 0 },
      { x: 1090, facing: -1, idx: order[1 % order.length], an: new SpriteAnimator(), t: rand(2, 3), busy: false, moves: 0 },
    ];

    this.game.touch.setVisible(false);
  }

  hit(px, py) {
    for (let i = 0; i < this.rects.length; i++) if (pointInRect(px, py, this.rects[i])) return i;
    return -1;
  }

  activate(i) {
    const item = ITEMS[i];
    if (this.game.audio) this.game.audio.play('ui');
    if (item.id === 'howto') { this.showHowTo = true; return; }
    if (item.go && this.game.scenes.has(item.go)) {
      this.game.scenes.go(item.go, item.params);
      return;
    }
    this.toast = { text: item.label + ' arrives in Stage ' + (item.stage || '?') + '.', t: 2.2 };
  }

  updateSlot(s, dt, other) {
    s.an.update(dt);
    s.t -= dt;
    if (s.t > 0) return;
    if (s.busy) {
      s.an.play('idle');
      s.busy = false;
      s.t = rand(1.6, 3.2);
    } else {
      s.an.play(pick(DECO_MOVES), { restart: true, fit: 0.9 });
      s.busy = true;
      s.t = 1.0;
      s.moves++;
      if (s.moves % 4 === 0 && this.game.roster.length > 2) { // swap to a new fighter
        let next = s.idx;
        while (next === s.idx || next === other.idx) next = Math.floor(Math.random() * this.game.roster.length);
        s.idx = next;
      }
    }
  }

  update(dt) {
    this.t += dt;
    const input = this.game.input;
    const p = input.pointer;

    for (const d of this.doodles) {
      d.x += d.vx * dt;
      d.rot += d.spin * dt;
      if (d.x > 1300) { d.x = -40; }
    }
    this.updateSlot(this.slots[0], dt, this.slots[1]);
    this.updateSlot(this.slots[1], dt, this.slots[0]);
    if (this.toast) { this.toast.t -= dt; if (this.toast.t <= 0) this.toast = null; }

    for (let i = 0; i < this.pop.length; i++) {
      const target = i === this.sel ? 1 : 0;
      this.pop[i] += (target - this.pop[i]) * Math.min(1, dt * 14);
    }

    if (input.menuPressed('mute') && this.game.audio) this.game.audio.toggleSound();

    if (this.showHowTo) {
      if (input.menuPressed('back') || input.menuPressed('confirm') || p.pressed) this.showHowTo = false;
      return;
    }

    if (input.menuPressed('up'))   this.sel = (this.sel + ITEMS.length - 1) % ITEMS.length;
    if (input.menuPressed('down')) this.sel = (this.sel + 1) % ITEMS.length;
    if (input.menuPressed('confirm')) this.activate(this.sel);

    if (p.moved && p.type === 'mouse') {
      const h = this.hit(p.x, p.y);
      if (h >= 0) this.sel = h;
    }
    if (p.pressed) {
      const h = this.hit(p.x, p.y);
      if (h >= 0) { this.sel = h; this.activate(h); }
    }
  }

  drawDoodle(ctx, d) {
    ctx.save();
    ctx.translate(d.x, d.y + Math.sin(this.t * d.f + d.p) * 12);
    ctx.rotate(d.rot);
    const s = d.size;
    ctx.beginPath();
    if (d.type === 'star') {
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? s : s * 0.45;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
    } else if (d.type === 'plane') {
      ctx.moveTo(-s, -s * 0.4); ctx.lineTo(s, 0); ctx.lineTo(-s, s * 0.4);
      ctx.lineTo(-s * 0.5, 0); ctx.closePath();
    } else if (d.type === 'pencil') {
      ctx.rect(-s, -s * 0.18, s * 1.5, s * 0.36);
      ctx.moveTo(s * 0.5, -s * 0.18); ctx.lineTo(s, 0); ctx.lineTo(s * 0.5, s * 0.18);
    } else {
      ctx.arc(0, 0, s * 0.7, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.restore();
  }

  render(ctx) {
    const W = 1280, H = 720;
    const theme = this.game.config.theme;
    const font = theme.font;

    // Chalkboard
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, theme.board[0]);
    g.addColorStop(1, theme.board[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    const v = ctx.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 800);
    v.addColorStop(0, 'rgba(255,255,255,0.05)');
    v.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);

    // Chalk doodles
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    for (const d of this.doodles) this.drawDoodle(ctx, d);

    // Wooden frame
    ctx.lineWidth = 24;
    ctx.strokeStyle = '#7a4a24';
    ctx.strokeRect(12, 12, W - 24, H - 24);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#a9713a';
    ctx.strokeRect(25, 25, W - 50, H - 50);

    // Fighters on the sides
    for (const s of this.slots) {
      const ch = this.game.roster[s.idx];
      const sheet = this.game.sprites.get(ch);
      drawCharacter(ctx, sheet, s.an, s.x, 640, { facing: s.facing, scale: 1.4, name: ch.name, color: ch.color, tagSize: 18 });
    }

    // Title (the name is long, so shrink the font until it fits)
    const title = this.game.config.title;
    ctx.font = '900 100px ' + font;
    const titleW = ctx.measureText(title).width + 30;
    const titleSize = Math.min(100, Math.floor(100 * 1000 / titleW));
    ctx.save();
    ctx.translate(W / 2, 112 + Math.sin(this.t * 2) * 6);
    ctx.rotate(-0.04 + Math.sin(this.t * 1.3) * 0.01);
    drawComicText(ctx, title, 0, 0, titleSize, theme.yellow, theme.ink, Math.max(8, titleSize * 0.14), font);
    ctx.restore();

    ctx.font = '700 28px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(247,241,220,0.85)';
    ctx.fillText('The classroom is now an arena', W / 2, 188);

    // Menu items
    for (let i = 0; i < ITEMS.length; i++) {
      const r = this.rects[i];
      const k = easeOutBack(clamp(this.pop[i], 0, 1));
      const sc = 1 + 0.06 * k;
      const selected = i === this.sel;
      const item = ITEMS[i];
      const available = item.id === 'howto' || (item.go && this.game.scenes.has(item.go));

      ctx.save();
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
      ctx.scale(sc, sc);
      roundRectPath(ctx, -r.w / 2 + 4, -r.h / 2 + 6, r.w, r.h, 16);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fill();
      roundRectPath(ctx, -r.w / 2, -r.h / 2, r.w, r.h, 16);
      ctx.fillStyle = selected ? theme.yellow : 'rgba(247,241,220,0.92)';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = theme.ink;
      ctx.stroke();

      ctx.font = '900 32px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = theme.ink;
      ctx.fillText(item.label, 0, 2);

      if (!available) {
        ctx.font = '900 14px ' + font;
        ctx.textAlign = 'right';
        ctx.fillStyle = '#b4472f';
        ctx.fillText('SOON', r.w / 2 - 18, 0);
      }
      if (selected) {
        ctx.fillStyle = theme.ink;
        const ax = -r.w / 2 - 26 + Math.sin(this.t * 8) * 4;
        ctx.beginPath();
        ctx.moveTo(ax - 10, -12); ctx.lineTo(ax + 8, 0); ctx.lineTo(ax - 10, 12);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // Hint for the selected item
    ctx.font = '700 22px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(247,241,220,0.9)';
    ctx.fillText(ITEMS[this.sel].hint, W / 2, 646);

    // Footer
    ctx.font = '700 16px ' + font;
    ctx.fillStyle = 'rgba(247,241,220,0.6)';
    ctx.textAlign = 'left';
    ctx.fillText('Roster: ' + this.game.roster.length + ' fighters', 52, 676);
    ctx.textAlign = 'right';
    ctx.fillText('v' + this.game.config.version, W - 52, 676);

    // Toast
    if (this.toast) {
      const a = clamp(this.toast.t / 0.5, 0, 1);
      ctx.globalAlpha = a;
      ctx.font = '900 24px ' + font;
      const w = ctx.measureText(this.toast.text).width + 48;
      roundRectPath(ctx, W / 2 - w / 2, 560, w, 50, 14);
      ctx.fillStyle = theme.ink;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = theme.yellow;
      ctx.fillText(this.toast.text, W / 2, 586);
      ctx.globalAlpha = 1;
    }

    if (this.showHowTo) this.renderHowTo(ctx, font, theme);
  }

  renderHowTo(ctx, font, theme) {
    const W = 1280, H = 720;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, 0, W, H);

    const px = 150, py = 60, pw = 980, ph = 600;
    roundRectPath(ctx, px, py, pw, ph, 22);
    ctx.fillStyle = theme.paper;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = theme.ink;
    ctx.stroke();

    ctx.font = '900 44px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.ink;
    ctx.fillText('HOW TO PLAY', W / 2, py + 52);

    let y = py + 108;
    for (const [label, text] of HOWTO_ROWS) {
      ctx.font = '900 21px ' + font;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#b4472f';
      ctx.fillText(label, px + 36, y);

      ctx.font = '700 21px ' + font;
      ctx.fillStyle = theme.ink;
      const lines = wrapText(ctx, text, pw - 300);
      for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], px + 250, y + i * 27);
      y += Math.max(1, lines.length) * 27 + 14;
    }

    ctx.font = '700 18px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(43,27,14,0.7)';
    ctx.fillText('Tap or press Esc / Enter to close', W / 2, py + ph - 26);
  }
}
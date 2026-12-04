// select-scene.js - character select (canvas-drawn): grid of every fighter in the roster + a big
// animated preview with class stats and catchphrase. Modes: 'survival' (pick a fighter and play),
// 'duel' (Player 1 picks, then Player 2 or the opponent; a pill switches P2 between Human and Computer),
// 'gallery' (just look at everyone; Enter cycles the preview animation).
// Controls: arrows/WASD move, Enter/Space/J choose, Esc back, T = Human/Computer (duel), mouse or touch (tap, tap again).
// Imports: Scene, CONFIG, utils, SpriteAnimator, drawCharacter. Exports: SelectScene.

import { Scene } from '../core/scene-manager.js';
import { CONFIG } from '../config.js';
import { roundRectPath, pointInRect, easeOutBack, clamp, wrapText } from '../utils.js';
import { SpriteAnimator } from '../systems/sprite-animator.js';
import { drawCharacter } from '../systems/draw-character.js';

const COLS = 4;
const GRID_X = 40, GRID_Y = 98, CARD_W = 172, CARD_H = 82, GAP = 10;
const PX = 770, PY = 66, PW = 470, PH = 624;
const BACK = { x: 40, y: 26, w: 120, h: 44 };
const BTN = { x: PX + PW / 2 - 130, y: PY + 562, w: 260, h: 48 };
const TOG = { x: 820, y: 20, w: 360, h: 40 };

// What the preview shows, in order: [animation, seconds]
const SEQ = [
  ['idle', 1.6], ['walk', 1.4], ['punch', 0.9], ['kick', 0.9], ['throw', 0.9],
  ['jump', 0.9], ['block', 0.9], ['special', 1.2], ['hurt', 0.8], ['ko', 1.5],
];

const CLASS_COLORS = { bruiser: '#e74c3c', speedster: '#f1c40f', thrower: '#3498db', prefect: '#2ecc71' };

const MAX = (() => {
  const c = Object.values(CONFIG.classes);
  return {
    hp: Math.max(...c.map((x) => x.hp)),
    speed: Math.max(...c.map((x) => x.speed)),
    damage: Math.max(...c.map((x) => x.damage)),
    def: Math.max(...c.map((x) => 1 / x.defense)),
  };
})();

function statsOf(cls) {
  const c = CONFIG.classes[cls];
  return [
    ['HP', c.hp / MAX.hp],
    ['Speed', c.speed / MAX.speed],
    ['Power', c.damage / MAX.damage],
    ['Defense', 1 / c.defense / MAX.def],
  ];
}

function fitFont(ctx, text, maxW, size, minSize, weight, font) {
  let s = size;
  ctx.font = weight + ' ' + s + 'px ' + font;
  while (s > minSize && ctx.measureText(text).width > maxW) {
    s -= 1;
    ctx.font = weight + ' ' + s + 'px ' + font;
  }
}

export class SelectScene extends Scene {
  enter(params) {
    const p = params || {};
    const g = this.game;
    this.mode = p.mode === 'gallery' ? 'gallery' : p.mode === 'duel' ? 'duel' : 'survival';
    this.t = 0;
    this.toast = null;
    this.step = 0;   // duel: 0 = Player 1 is choosing, 1 = Player 2 / opponent is choosing
    this.p1 = -1;    // duel: roster index of Player 1's fighter

    const cpuSetting = g.settings.duelCpu;
    this.cpu = cpuSetting === null || cpuSetting === undefined ? !!g.touch.enabled : !!cpuSetting;

    const roster = g.roster;
    this.rects = roster.map((_, i) => ({
      x: GRID_X + (i % COLS) * (CARD_W + GAP),
      y: GRID_Y + Math.floor(i / COLS) * (CARD_H + GAP),
      w: CARD_W,
      h: CARD_H,
    }));
    this.pop = roster.map(() => 0);

    const last = roster.findIndex((c) => c.id === g.settings.lastFighter);
    this.sel = last >= 0 ? last : 0;

    this.an = new SpriteAnimator();
    this.resetPreview();
    g.touch.setVisible(false);
  }

  resetPreview() {
    this.seqI = 0;
    this.seqT = 0;
    this.an.play('idle', { restart: true });
  }

  nextAnim() {
    this.seqI = (this.seqI + 1) % SEQ.length;
    this.seqT = 0;
    const [name, secs] = SEQ[this.seqI];
    this.an.play(name, { restart: true, fit: secs * 0.9 });
  }

  select(i) {
    if (i === this.sel) return;
    this.sel = i;
    this.resetPreview();
  }

  toggleCpu() {
    this.cpu = !this.cpu;
    this.game.settings.duelCpu = this.cpu;
    this.game.storage.saveSettings(this.game.settings);
    this.game.audio.play('ui');
  }

  goBack() {
    if (this.mode === 'duel' && this.step === 1) {
      this.step = 0;
      this.select(this.p1);
      this.game.audio.play('ui');
    } else {
      this.game.scenes.go('menu');
    }
  }

  choose() {
    const g = this.game;
    const ch = g.roster[this.sel];
    if (this.mode === 'gallery') { this.nextAnim(); return; }

    if (this.mode === 'duel') {
      if (this.step === 0) {
        this.p1 = this.sel;
        g.settings.lastFighter = ch.id;
        g.storage.saveSettings(g.settings);
        this.step = 1;
        this.select((this.sel + 1) % g.roster.length);
        g.audio.play('ui');
        return;
      }
      if (this.sel === this.p1) {
        this.toast = { text: 'Pick a different fighter!', t: 1.8 };
        g.audio.play('deny');
        return;
      }
      g.scenes.go('duel', { p1: g.roster[this.p1].id, p2: ch.id, cpu: this.cpu });
      return;
    }

    g.settings.lastFighter = ch.id;
    g.storage.saveSettings(g.settings);
    g.scenes.go('game', { mode: this.mode, fighterId: ch.id });
  }

  hit(px, py) {
    for (let i = 0; i < this.rects.length; i++) if (pointInRect(px, py, this.rects[i])) return i;
    return -1;
  }

  update(dt) {
    this.t += dt;
    const input = this.game.input;
    const p = input.pointer;
    const n = this.game.roster.length;

    // preview animation sequence
    this.an.update(dt);
    this.seqT += dt;
    if (this.seqT >= SEQ[this.seqI][1]) this.nextAnim();

    if (this.toast) { this.toast.t -= dt; if (this.toast.t <= 0) this.toast = null; }
    for (let i = 0; i < n; i++) {
      this.pop[i] += ((i === this.sel ? 1 : 0) - this.pop[i]) * Math.min(1, dt * 14);
    }

    // keyboard / gamepad
    let s = this.sel;
    if (input.menuPressed('left')) s = Math.max(0, s - 1);
    if (input.menuPressed('right')) s = Math.min(n - 1, s + 1);
    if (input.menuPressed('up') && s - COLS >= 0) s -= COLS;
    if (input.menuPressed('down')) {
      if (s + COLS < n) s += COLS;
      else if (Math.floor(s / COLS) < Math.floor((n - 1) / COLS)) s = n - 1;
    }
    this.select(s);

    if (this.mode === 'duel' && input.menuPressed('tool')) this.toggleCpu();
    if (input.menuPressed('confirm')) this.choose();
    if (input.menuPressed('back')) { this.goBack(); return; }

    // pointer
    if (p.moved && p.type === 'mouse') {
      const h = this.hit(p.x, p.y);
      if (h >= 0) this.select(h);
    }
    if (p.pressed) {
      if (pointInRect(p.x, p.y, BACK)) { this.goBack(); return; }
      if (this.mode === 'duel' && pointInRect(p.x, p.y, TOG)) { this.toggleCpu(); return; }
      if (pointInRect(p.x, p.y, BTN)) { this.choose(); return; }
      const h = this.hit(p.x, p.y);
      if (h >= 0) {
        if (h === this.sel) this.choose();
        else this.select(h);
      }
    }
  }

  titleText() {
    if (this.mode === 'gallery') return 'MEET THE FIGHTERS';
    if (this.mode === 'duel') return this.step === 0 ? 'PLAYER 1: CHOOSE' : this.cpu ? 'CHOOSE YOUR OPPONENT' : 'PLAYER 2: CHOOSE';
    return 'CHOOSE YOUR FIGHTER';
  }

  buttonText() {
    if (this.mode === 'gallery') return 'NEXT MOVE \u25B6';
    if (this.mode === 'duel' && this.step === 0) return 'P1 READY';
    return 'FIGHT!';
  }

  render(ctx) {
    const W = 1280, H = 720;
    const theme = this.game.config.theme;
    const font = theme.font;
    const roster = this.game.roster;

    // chalkboard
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
    ctx.lineWidth = 24;
    ctx.strokeStyle = '#7a4a24';
    ctx.strokeRect(12, 12, W - 24, H - 24);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#a9713a';
    ctx.strokeRect(25, 25, W - 50, H - 50);

    // title
    ctx.font = '900 38px ' + font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = theme.ink;
    const title = this.titleText();
    ctx.strokeText(title, 470, 62);
    ctx.fillStyle = theme.yellow;
    ctx.fillText(title, 470, 62);

    // back button
    roundRectPath(ctx, BACK.x, BACK.y, BACK.w, BACK.h, 12);
    ctx.fillStyle = theme.paper;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = theme.ink;
    ctx.stroke();
    ctx.font = '900 22px ' + font;
    ctx.fillStyle = theme.ink;
    ctx.fillText('\u2039 Back', BACK.x + BACK.w / 2, BACK.y + BACK.h / 2 + 1);

    // duel: Human / Computer switch for Player 2
    if (this.mode === 'duel') {
      roundRectPath(ctx, TOG.x, TOG.y, TOG.w, TOG.h, 20);
      ctx.fillStyle = this.cpu ? '#ffb347' : '#6ee7a8';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = theme.ink;
      ctx.stroke();
      ctx.font = '900 20px ' + font;
      ctx.fillStyle = theme.ink;
      ctx.fillText('Player 2: ' + (this.cpu ? 'COMPUTER' : 'HUMAN') + '  (tap / T)', TOG.x + TOG.w / 2, TOG.y + TOG.h / 2 + 1);
    }

    // fighter cards
    for (let i = 0; i < roster.length; i++) {
      const ch = roster[i];
      const r = this.rects[i];
      const selected = i === this.sel;
      const k = easeOutBack(clamp(this.pop[i], 0, 1));
      const sc = 1 + 0.05 * k;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      roundRectPath(ctx, -r.w / 2 + 3, -r.h / 2 + 5, r.w, r.h, 14);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fill();
      roundRectPath(ctx, -r.w / 2, -r.h / 2, r.w, r.h, 14);
      ctx.fillStyle = selected ? theme.yellow : 'rgba(247,241,220,0.92)';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = theme.ink;
      ctx.stroke();

      // face with outfit-coloured ring
      const fx = -r.w / 2 + 38, fr = 29;
      ctx.beginPath();
      ctx.arc(fx, 0, fr + 4, 0, Math.PI * 2);
      ctx.fillStyle = ch.color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.save();
      ctx.beginPath();
      ctx.arc(fx, 0, fr, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(ch.face, fx - fr, -fr, fr * 2, fr * 2);
      ctx.restore();

      // name + class
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = theme.ink;
      fitFont(ctx, ch.name, 90, 21, 12, 900, font);
      ctx.fillText(ch.name, fx + fr + 12, -10);
      ctx.font = '700 14px ' + font;
      ctx.fillStyle = '#6b4a2b';
      ctx.fillText(CONFIG.classes[ch.className].label, fx + fr + 12, 13);

      // duel: Player 1's pick is taken
      if (this.mode === 'duel' && this.step === 1 && i === this.p1) {
        roundRectPath(ctx, -r.w / 2, -r.h / 2, r.w, r.h, 14);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fill();
        ctx.font = '900 30px ' + font;
        ctx.textAlign = 'center';
        ctx.fillStyle = theme.yellow;
        ctx.fillText('P1', 0, 2);
      }
      ctx.restore();
    }

    // preview panel
    const ch = roster[this.sel];
    const cls = CONFIG.classes[ch.className];
    roundRectPath(ctx, PX, PY, PW, PH, 22);
    ctx.fillStyle = theme.paper;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = theme.ink;
    ctx.stroke();

    const wx = PX + 18, wy = PY + 14, ww = PW - 36, wh = 262;
    ctx.save();
    roundRectPath(ctx, wx, wy, ww, wh, 14);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, wy, 0, wy + wh);
    sky.addColorStop(0, '#cfe8ff');
    sky.addColorStop(1, '#eaf4ff');
    ctx.fillStyle = sky;
    ctx.fillRect(wx, wy, ww, wh);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = ch.color;
    ctx.fillRect(wx, wy, ww, wh);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#c9a26a';
    ctx.fillRect(wx, wy + 224, ww, wh - 224);
    ctx.strokeStyle = 'rgba(90,54,26,0.35)';
    ctx.lineWidth = 2;
    for (let x = wx - 20; x < wx + ww + 40; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, wy + 224);
      ctx.lineTo(x - 24, wy + wh);
      ctx.stroke();
    }
    const sheet = this.game.sprites.get(ch);
    drawCharacter(ctx, sheet, this.an, PX + PW / 2, wy + 238, { facing: 1, scale: 1.4, tag: false });
    ctx.font = '900 14px ' + font;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(43,27,14,0.55)';
    ctx.fillText(SEQ[this.seqI][0].toUpperCase(), wx + ww - 12, wy + 18);
    ctx.restore();
    roundRectPath(ctx, wx, wy, ww, wh, 14);
    ctx.lineWidth = 4;
    ctx.strokeStyle = theme.ink;
    ctx.stroke();

    // name + class line
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.ink;
    fitFont(ctx, ch.name, PW - 50, 40, 22, 900, font);
    ctx.fillText(ch.name, PX + PW / 2, PY + 308);
    ctx.fillStyle = '#6b4a2b';
    fitFont(ctx, cls.label + ' \u00B7 ' + cls.desc, PW - 40, 18, 12, 700, font);
    ctx.fillText(cls.label + ' \u00B7 ' + cls.desc, PX + PW / 2, PY + 342);

    // stat bars
    const stats = statsOf(ch.className);
    for (let i = 0; i < stats.length; i++) {
      const y = PY + 376 + i * 26;
      ctx.font = '900 17px ' + font;
      ctx.textAlign = 'left';
      ctx.fillStyle = theme.ink;
      ctx.fillText(stats[i][0], PX + 34, y);
      const bx = PX + 130, bw = PW - 130 - 40, bh = 16;
      roundRectPath(ctx, bx, y - bh / 2, bw, bh, 8);
      ctx.fillStyle = 'rgba(43,27,14,0.18)';
      ctx.fill();
      roundRectPath(ctx, bx, y - bh / 2, Math.max(bh, bw * clamp(stats[i][1], 0.05, 1)), bh, 8);
      ctx.fillStyle = CLASS_COLORS[ch.className];
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = theme.ink;
      ctx.stroke();
    }

    // special + catchphrase
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b4472f';
    ctx.font = '900 18px ' + font;
    ctx.fillText('Special: ' + cls.special.name, PX + PW / 2, PY + 488);
    if (ch.catchphrase) {
      ctx.font = 'italic 700 20px ' + font;
      ctx.fillStyle = theme.ink;
      const lines = wrapText(ctx, '\u201C' + ch.catchphrase + '\u201D', PW - 60).slice(0, 2);
      for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], PX + PW / 2, PY + 518 + i * 26);
    }

    // action button
    roundRectPath(ctx, BTN.x + 3, BTN.y + 5, BTN.w, BTN.h, 14);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fill();
    roundRectPath(ctx, BTN.x, BTN.y, BTN.w, BTN.h, 14);
    ctx.fillStyle = theme.yellow;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = theme.ink;
    ctx.stroke();
    ctx.font = '900 28px ' + font;
    ctx.fillStyle = theme.ink;
    ctx.fillText(this.buttonText(), BTN.x + BTN.w / 2, BTN.y + BTN.h / 2 + 1);

    // footer hint
    ctx.font = '700 16px ' + font;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(247,241,220,0.7)';
    const hint = this.game.touch.enabled
      ? 'Tap a fighter, tap again to choose'
      : 'Arrows / WASD browse \u00B7 Enter choose \u00B7 Esc back' + (this.mode === 'duel' ? ' \u00B7 T human / computer' : '');
    ctx.fillText(hint, 44, 672);

    // toast
    if (this.toast) {
      ctx.globalAlpha = clamp(this.toast.t / 0.5, 0, 1);
      ctx.font = '900 24px ' + font;
      const tw = ctx.measureText(this.toast.text).width + 48;
      roundRectPath(ctx, 405 - tw / 2, 600, tw, 50, 14);
      ctx.fillStyle = theme.ink;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = theme.yellow;
      ctx.fillText(this.toast.text, 405, 626);
      ctx.globalAlpha = 1;
    }
  }
}
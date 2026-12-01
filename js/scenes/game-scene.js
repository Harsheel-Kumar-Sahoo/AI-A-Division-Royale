// game-scene.js - Stage 3: the combat training room (reached via Play Survival > pick a fighter).
// Your fighter vs. one computer rival (fights back by default); includes camera shake, hit-pause,
// slow-mo KO, HUD, a basic pause menu and a defeat screen. Stage 4 turns this into the wave-survival mode.
// Imports: Scene, CONFIG, utils, Camera, ParticleSystem, ProjectilePool, Player, Rival, Combat, HUD. Exports: GameScene.

import { Scene } from '../core/scene-manager.js';
import { CONFIG } from '../config.js';
import { roundRectPath, pointInRect, pick, clamp, easeOutBack, formatTime } from '../utils.js';
import { Camera } from '../core/camera.js';
import { ParticleSystem } from '../entities/particle.js';
import { ProjectilePool } from '../entities/projectile.js';
import { Player } from '../entities/player.js';
import { Rival } from '../entities/enemy.js';
import { Combat } from '../systems/combat.js';
import { HUD } from '../ui/hud.js';

const PAUSE_ITEMS = ['Resume', 'Sound', 'Quit to Menu'];
const PAUSE_RECTS = PAUSE_ITEMS.map((_, i) => ({ x: 490, y: 290 + i * 74, w: 300, h: 58 }));
const OVER_RECTS = [{ x: 380, y: 470, w: 240, h: 60 }, { x: 660, y: 470, w: 240, h: 60 }];
const MODE_BTN = { x: 440, y: 88, w: 400, h: 32 };
const MODE_LABELS = { fight: 'Fights back', passive: 'Passive', block: 'Blocking' };
const OVER_INPUT_DELAY = 2.0; // seconds before the defeat buttons react (so button-mashing does not skip the screen)

function drawButton(ctx, r, text, selected) {
  const theme = CONFIG.theme;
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
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.ink;
  ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2 + 1);
}

export class GameScene extends Scene {
  enter(params) {
    const g = this.game;
    const T = CONFIG.testArena;
    this.params = params || {};
    const roster = g.roster;
    const pc = roster.find((c) => c.id === this.params.fighterId) || roster[0];
    const others = roster.filter((c) => c.id !== pc.id);
    const rc = others.length ? pick(others) : pc;

    this.camera = new Camera();
    this.particles = new ParticleSystem(CONFIG.pools.particles);
    this.projectiles = new ProjectilePool(CONFIG.pools.projectiles);
    const world = { audio: g.audio, particles: this.particles, camera: this.camera };

    this.player = new Player(pc, g.sprites.get(pc), { x: 360, facing: 1, team: 0, group: 'p1', world });
    this.rival = new Rival(rc, g.sprites.get(rc), {
      x: 920, facing: -1, team: 1, hpMul: T.rivalHpMul, dmgMul: T.rivalDamageMul, world,
    });
    this.fighters = [this.player, this.rival];
    this.combat = new Combat({
      particles: this.particles, projectiles: this.projectiles, camera: this.camera, audio: g.audio,
      onKO: (a, t) => this.onKO(a, t),
    });
    this.hud = new HUD();

    this.t = 0;          // real time (animations of UI)
    this.time = 0;       // play time
    this.kills = 0;
    this.slow = 0;
    this.respawn = 0;
    this.banner = null;
    this.paused = false;
    this.psel = 0;
    this.over = false;
    this.overT = 0;
    this.osel = 0;

    g.touch.setVisible(true);
  }

  exit() { this.game.touch.setVisible(false); }

  // ---------- events ----------
  onKO(att, tgt) {
    const g = this.game;
    if (tgt === this.rival) {
      this.kills++;
      this.respawn = CONFIG.testArena.respawnDelay;
      this.slow = 0.5;
      this.showBanner('K.O.!', 1.3, '#ffd93d');
    } else if (tgt === this.player) {
      this.over = true;
      this.overT = 0;
      this.slow = 0.9;
      g.touch.setVisible(false);
      g.audio.play('gameOver');
      this.showBanner('DEFEATED', 1.6, '#ff6b6b');
    }
  }

  showBanner(text, dur, color) { this.banner = { text, t: 0, dur, color }; }

  cycleMode() {
    const modes = CONFIG.testArena.modes;
    const next = modes[(modes.indexOf(this.rival.mode) + 1) % modes.length];
    this.rival.setMode(next);
    this.game.audio.play('ui');
  }

  respawnRival() {
    const d = this.rival;
    const x = this.player.x < 640 ? 1000 : 280;
    d.reset(x, x > this.player.x ? -1 : 1);
    d.invuln = 1.0;
    d.thinkT = 1.0;
    this.particles.ring(x, d.y - 6, 120, { color: '#ffffff', life: 0.5, squash: 0.3 });
    this.particles.dust(x, d.y, 8);
  }

  // ---------- pause ----------
  openPause() {
    this.paused = true;
    this.psel = 0;
    this.game.touch.setVisible(false); // the touch layer would swallow taps meant for the menu buttons
  }

  closePause() {
    this.paused = false;
    this.game.touch.setVisible(true);
  }

  pauseAction(i) {
    this.game.audio.play('ui');
    if (i === 0) this.closePause();
    else if (i === 1) this.game.audio.toggleSound();
    else this.game.scenes.go('menu');
  }

  updatePause() {
    const input = this.game.input;
    const p = input.pointer;
    if (input.menuPressed('pause')) { this.closePause(); return; }
    if (input.menuPressed('quit')) { this.game.scenes.go('menu'); return; }
    if (input.menuPressed('up')) this.psel = (this.psel + PAUSE_ITEMS.length - 1) % PAUSE_ITEMS.length;
    if (input.menuPressed('down')) this.psel = (this.psel + 1) % PAUSE_ITEMS.length;
    if (input.menuPressed('confirm')) { this.pauseAction(this.psel); return; }
    for (let i = 0; i < PAUSE_RECTS.length; i++) {
      if (p.moved && p.type === 'mouse' && pointInRect(p.x, p.y, PAUSE_RECTS[i])) this.psel = i;
      if (p.pressed && pointInRect(p.x, p.y, PAUSE_RECTS[i])) { this.psel = i; this.pauseAction(i); return; }
    }
  }

  // ---------- defeat screen ----------
  updateOver() {
    if (this.overT < OVER_INPUT_DELAY) return;
    const input = this.game.input;
    const p = input.pointer;
    const retry = () => this.game.scenes.go('game', this.params);
    const menu = () => this.game.scenes.go('menu');
    if (input.menuPressed('left') || input.menuPressed('right')) this.osel = 1 - this.osel;
    if (input.menuPressed('confirm')) { if (this.osel === 0) retry(); else menu(); return; }
    if (input.menuPressed('quit') || input.menuPressed('pause')) { menu(); return; }
    if (p.pressed) {
      if (pointInRect(p.x, p.y, OVER_RECTS[0])) retry();
      else if (pointInRect(p.x, p.y, OVER_RECTS[1])) menu();
    }
  }

  // ---------- update ----------
  update(dt) {
    const g = this.game;
    const input = g.input;
    this.t += dt;

    if (input.menuPressed('mute')) g.audio.toggleSound();
    if (this.paused) { this.updatePause(); return; }
    if (!this.over && input.menuPressed('pause')) { this.openPause(); return; }
    if (this.over) {
      this.overT += dt; // real time, so the defeat screen appears even during hit-pause / slow-mo
      this.updateOver();
    }

    if (!this.over) {
      if (input.menuPressed('tool')) this.cycleMode();
      if (input.pointer.pressed && pointInRect(input.pointer.x, input.pointer.y, MODE_BTN)) this.cycleMode();
      this.player.sample(input); // every step, so presses during hit-pause are buffered
    }
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.dur) this.banner = null;
    }

    const frozen = this.camera.pause > 0;
    this.camera.update(dt);
    this.hud.update(dt, this.player, this.rival);
    if (frozen) return;

    let wdt = dt;
    if (this.slow > 0) { this.slow -= dt; wdt = dt * 0.35; }
    if (!this.over) this.time += dt;

    this.rival.think(wdt, this.player);
    if (this.rival.state === 'ko') {
      this.respawn -= wdt;
      if (this.respawn <= 0) this.respawnRival();
    }
    for (const f of this.fighters) f.update(wdt);
    this.combat.update(wdt, this.fighters);
    this.particles.update(wdt);
  }

  // ---------- drawing ----------
  drawArena(ctx) {
    const W = 1280;
    const floor = CONFIG.arena.floorY;
    const font = CONFIG.theme.font;

    // wall (drawn past the screen edges so camera shake never shows a gap)
    let g = ctx.createLinearGradient(0, -40, 0, floor);
    g.addColorStop(0, '#efe4c4');
    g.addColorStop(1, '#d9c9a0');
    ctx.fillStyle = g;
    ctx.fillRect(-40, -40, W + 80, floor + 40);

    // windows
    for (const wx of [70, 1010]) {
      ctx.fillStyle = '#7a4a24';
      ctx.fillRect(wx - 8, 92, 216, 196);
      const sky = ctx.createLinearGradient(0, 100, 0, 280);
      sky.addColorStop(0, '#8fd0ff');
      sky.addColorStop(1, '#d8f0ff');
      ctx.fillStyle = sky;
      ctx.fillRect(wx, 100, 200, 180);
      ctx.fillStyle = '#7a4a24';
      ctx.fillRect(wx + 96, 100, 8, 180);
      ctx.fillRect(wx, 186, 200, 8);
    }

    // chalkboard
    roundRectPath(ctx, 380, 84, 520, 214, 10);
    ctx.fillStyle = '#7a4a24';
    ctx.fill();
    roundRectPath(ctx, 392, 96, 496, 190, 6);
    ctx.fillStyle = '#24493a';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '900 38px ' + font;
    ctx.fillText('AI-A DIVISION', 640, 160);
    ctx.fillText('ROYALE', 640, 206);
    ctx.font = '700 20px ' + font;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('~ training room ~', 640, 254);
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(420, 292, 120, 6);

    // skirting + floor
    ctx.fillStyle = '#8a5a2e';
    ctx.fillRect(-40, floor - 22, W + 80, 22);
    g = ctx.createLinearGradient(0, floor, 0, 760);
    g.addColorStop(0, '#c9a26a');
    g.addColorStop(1, '#9c7340');
    ctx.fillStyle = g;
    ctx.fillRect(-40, floor, W + 80, 760 - floor);
    ctx.strokeStyle = 'rgba(90,54,26,0.3)';
    ctx.lineWidth = 2;
    for (let x = -60; x < W + 80; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, floor);
      ctx.lineTo(x - 40, 760);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(-40, floor, W + 80, 3);
  }

  drawDebug(ctx) {
    ctx.lineWidth = 2;
    for (const f of this.fighters) {
      const h = f.hurtbox();
      ctx.strokeStyle = '#2ecc71';
      ctx.strokeRect(h.x, h.y, h.w, h.h);
      if (f.attack && !f.attack.def.ranged) {
        const b = this.combat.hitbox(f);
        ctx.strokeStyle = f.attackPhase() === 'active' ? '#ff3b3b' : 'rgba(255,59,59,0.35)';
        ctx.strokeRect(b.x, b.y, b.w, b.h);
      }
    }
  }

  render(ctx) {
    const cam = this.camera;
    const theme = CONFIG.theme;
    const font = theme.font;

    ctx.save();
    ctx.translate(cam.x, cam.y);
    this.drawArena(ctx);
    this.rival.render(ctx);
    this.player.render(ctx);

    // "you are here" arrow above the player's name tag
    const p = this.player;
    if (p.state !== 'ko') {
      const ty = p.y - CONFIG.sprite.tagOffset * p.scale - 52 + Math.sin(this.t * 6) * 3;
      ctx.beginPath();
      ctx.moveTo(p.x - 10, ty - 8);
      ctx.lineTo(p.x + 10, ty - 8);
      ctx.lineTo(p.x, ty + 6);
      ctx.closePath();
      ctx.fillStyle = theme.yellow;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = theme.ink;
      ctx.stroke();
    }

    this.projectiles.render(ctx);
    this.particles.render(ctx);
    if (CONFIG.debug.hitboxes) this.drawDebug(ctx);
    ctx.restore();

    this.hud.render(ctx, {
      player: this.player,
      target: this.rival,
      label: 'RIVAL: ' + MODE_LABELS[this.rival.mode].toUpperCase() + '   (T / tap to change)',
      kills: this.kills,
      touch: this.game.touch.enabled,
    });

    // big banner (K.O.!, DEFEATED)
    if (this.banner) {
      const b = this.banner;
      const k = easeOutBack(clamp(b.t / 0.3, 0, 1));
      const a = clamp((b.dur - b.t) / 0.3, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(640, 300);
      ctx.rotate(-0.05);
      ctx.scale(0.4 + 0.6 * k, 0.4 + 0.6 * k);
      ctx.font = '900 120px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 18;
      ctx.strokeStyle = theme.ink;
      ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, 0, 0);
      ctx.restore();
    }

    if (this.over && this.overT > 1.0) this.drawOver(ctx);
    if (this.paused) this.drawPause(ctx);
  }

  drawOver(ctx) {
    const theme = CONFIG.theme;
    const k = clamp((this.overT - 1.0) / 0.4, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,' + 0.6 * k + ')';
    ctx.fillRect(0, 0, 1280, 720);
    if (this.overT < 1.6) return;

    roundRectPath(ctx, 340, 150, 600, 410, 22);
    ctx.fillStyle = theme.paper;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = theme.ink;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 56px ' + theme.font;
    ctx.fillStyle = '#b4472f';
    ctx.fillText('DEFEATED!', 640, 215);
    ctx.font = '700 24px ' + theme.font;
    ctx.fillStyle = theme.ink;
    ctx.fillText(this.player.name + ' went down', 640, 268);
    ctx.font = '900 26px ' + theme.font;
    ctx.fillText('Rivals floored: ' + this.kills, 640, 330);
    ctx.fillText('Best combo: ' + this.player.maxCombo, 640, 372);
    ctx.fillText('Time: ' + formatTime(this.time), 640, 414);
    const ready = this.overT >= OVER_INPUT_DELAY;
    ctx.globalAlpha = ready ? 1 : 0.55;
    drawButton(ctx, OVER_RECTS[0], 'Retry', this.osel === 0);
    drawButton(ctx, OVER_RECTS[1], 'Menu', this.osel === 1);
    ctx.globalAlpha = 1;
  }

  drawPause(ctx) {
    const theme = CONFIG.theme;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, 1280, 720);
    roundRectPath(ctx, 440, 200, 400, 330, 22);
    ctx.fillStyle = theme.paper;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = theme.ink;
    ctx.stroke();
    ctx.font = '900 46px ' + theme.font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.ink;
    ctx.fillText('PAUSED', 640, 245);
    for (let i = 0; i < PAUSE_ITEMS.length; i++) {
      const text = i === 1 ? 'Sound: ' + (this.game.audio.enabled ? 'ON' : 'OFF') : PAUSE_ITEMS[i];
      drawButton(ctx, PAUSE_RECTS[i], text, i === this.psel);
    }
    ctx.font = '700 16px ' + theme.font;
    ctx.fillStyle = 'rgba(43,27,14,0.65)';
    ctx.fillText('P / Esc resume  \u00B7  Q quit  \u00B7  M sound', 640, 512);
  }
}
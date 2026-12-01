// game-scene.js - SURVIVAL mode (Play Survival > pick a fighter): endless waves of classmates with AI,
// attack tokens, pickups, between-wave upgrades, camera shake / hit-pause, HUD, pause menu, and the hand-off
// to the Game Over scene (which shows stats and the top-5 scores).
// Every 5th wave spawns an ELITE classmate for now; Stage 5 replaces it with the real boss.
// Imports: Scene, CONFIG, utils, Camera, ParticleSystem, ProjectilePool, Player, Enemy, Pickup, Combat,
//          AttackTokens, WaveManager, HUD. Exports: GameScene.

import { Scene } from '../core/scene-manager.js';
import { CONFIG } from '../config.js';
import { roundRectPath, pointInRect, clamp, easeOutBack, rectsOverlap, chance, rand } from '../utils.js';
import { Camera } from '../core/camera.js';
import { ParticleSystem } from '../entities/particle.js';
import { ProjectilePool } from '../entities/projectile.js';
import { Player } from '../entities/player.js';
import { Enemy } from '../entities/enemy.js';
import { Pickup, rollDrop, PICKUP_INFO } from '../entities/pickup.js';
import { Combat } from '../systems/combat.js';
import { AttackTokens } from '../systems/ai.js';
import { WaveManager, applyUpgrade } from '../systems/wave-manager.js';
import { HUD } from '../ui/hud.js';

const PAUSE_ITEMS = ['Resume', 'Sound', 'Quit to Menu'];
const PAUSE_RECTS = PAUSE_ITEMS.map((_, i) => ({ x: 490, y: 290 + i * 74, w: 300, h: 58 }));
const MAX_PICKUPS = 8;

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
    this.params = params || {};
    const roster = g.roster;
    const pc = roster.find((c) => c.id === this.params.fighterId) || roster[0];
    this.pc = pc;
    this.diff = CONFIG.ai.difficulty[g.settings.difficulty] || CONFIG.ai.difficulty.normal;

    this.camera = new Camera();
    this.particles = new ParticleSystem(CONFIG.pools.particles);
    this.projectiles = new ProjectilePool(CONFIG.pools.projectiles);
    this.world = { audio: g.audio, particles: this.particles, camera: this.camera };

    this.player = new Player(pc, g.sprites.get(pc), { x: 640, facing: 1, team: 0, group: 'p1', world: this.world });
    this.enemies = [];
    this.fighters = [this.player];
    this.pickups = [];
    this.tokens = new AttackTokens(CONFIG.waves.attackTokens);
    this.aiWorld = { player: this.player, tokens: this.tokens };
    this.combat = new Combat({
      particles: this.particles, projectiles: this.projectiles, camera: this.camera, audio: g.audio,
      onKO: (a, t) => this.onKO(a, t),
      onHit: (a, t) => this.onHit(a, t),
    });
    this.hud = new HUD();

    this.t = 0;          // real time (UI animations)
    this.time = 0;       // play time
    this.kills = 0;
    this.slow = 0;
    this.banner = null;
    this.warm = [];      // sprite sheets still to be built during the wave banner
    this.focus = null;   // last enemy the player hit (shown in the HUD)
    this.focusT = 0;
    this.paused = false;
    this.psel = 0;
    this.over = false;
    this.overT = 0;
    this.finished = false;

    this.waves = new WaveManager({
      roster, playerId: pc.id, diff: this.diff,
      onSpawn: (spec) => this.spawnEnemy(spec),
      onWaveStart: (n, boss, total, cast) => this.onWaveStart(n, boss, total, cast),
      onWaveClear: (n) => this.onWaveClear(n),
      onUpgrade: (n) => this.game.scenes.push('upgrade', { wave: n }),
    });

    g.touch.setVisible(true);
    this.waves.startWave(1);
  }

  exit() { this.game.touch.setVisible(false); }

  // The upgrade scene was pushed on top of this one
  pause() { this.game.touch.setVisible(false); }

  // The upgrade scene was closed: result = { key }
  resume(result) {
    if (this.over) return;
    this.game.touch.setVisible(true);
    if (result && result.key) {
      const msg = applyUpgrade(this.player, result.key);
      this.particles.text(this.player.x, this.player.y - 215, msg, { color: '#ffd93d', size: 32, life: 1.4, vy: -70 });
      this.particles.stars(this.player.x, this.player.y - 90, 8, '#ffd93d');
      this.game.audio.play('pickup');
    }
    this.waves.nextWave();
  }

  // ---------- wave events ----------
  onWaveStart(n, boss, total, cast) {
    this.warm = cast.slice(); // build their sprite sheets one per step while the banner is up
    this.bossWave = boss;
    this.showBanner(
      boss ? 'ELITE WAVE ' + n : 'WAVE ' + n,
      boss ? 'A tough classmate leads the charge!' : total + ' classmates incoming',
      boss ? 2.2 : CONFIG.waves.bannerTime,
      boss ? '#ff6b6b' : '#ffd93d'
    );
    this.game.audio.play(boss ? 'bossIntro' : 'waveStart');
  }

  onWaveClear(n) {
    this.projectiles.clear();
    this.showBanner('WAVE ' + n + ' COMPLETE!', 'Get ready to power up', CONFIG.waves.bannerTime, '#6ee7a8');
    this.game.audio.play('victory');
  }

  spawnEnemy(s) {
    const g = this.game;
    const sheet = g.sprites.get(s.character);
    const x = s.side < 0 ? 70 : 1210;
    const e = new Enemy(s.character, sheet, {
      x, facing: -s.side, team: 1,
      hpMul: s.hpMul, dmgMul: s.dmgMul,
      speedMul: this.diff.speedMul * rand(0.92, 1.08),
      scale: s.scale, elite: s.elite, diff: this.diff,
      world: this.world,
    });
    e.invuln = 0.5; // short flicker on arrival
    this.enemies.push(e);
    this.rebuild();
    this.particles.ring(x, e.y - 6, 90 * s.scale, { color: '#ffffff', life: 0.45, squash: 0.3 });
    this.particles.dust(x, e.y, 6);
  }

  rebuild() { this.fighters = [this.player, ...this.enemies]; }

  aliveCount() {
    let n = 0;
    for (const e of this.enemies) if (e.state !== 'ko') n++;
    return n;
  }

  // ---------- combat events ----------
  onHit(att, tgt) {
    if (att === this.player && tgt !== this.player) {
      this.focus = tgt;
      this.focusT = 4;
    }
  }

  onKO(att, tgt) {
    const g = this.game;
    if (tgt === this.player) {
      this.over = true;
      this.overT = 0;
      this.slow = 0.9;
      g.touch.setVisible(false);
      g.audio.play('gameOver');
      this.showBanner('DEFEATED', 1.8, '', '#ff6b6b');
      return;
    }
    this.kills++;
    this.tokens.release(tgt);
    this.dropFor(tgt);
    if (this.aliveCount() === 0 && this.waves.toSpawn === 0) {
      this.slow = 0.5;
      this.showBanner('K.O.!', 1.0, '', '#ffd93d');
    }
  }

  dropFor(e) {
    if (e.elite) {
      for (let i = 0; i < CONFIG.pickups.eliteDrops; i++) this.addPickup(rollDrop(), e.x + (i ? 40 : -40));
    } else if (chance(CONFIG.pickups.dropChance)) {
      this.addPickup(rollDrop(), e.x);
    }
  }

  addPickup(type, x) {
    if (this.pickups.length >= MAX_PICKUPS) this.pickups.shift();
    this.pickups.push(new Pickup(type, x));
  }

  collect(pk) {
    const T = CONFIG.pickups.types;
    const p = this.player;
    const ps = this.particles;
    const col = PICKUP_INFO[pk.type].color;
    let text = '';
    switch (pk.type) {
      case 'health': {
        const before = p.hp;
        p.hp = Math.min(p.maxHp, p.hp + T.health.heal);
        text = '+' + Math.round(p.hp - before) + ' HP';
        break;
      }
      case 'speed':
        p.buffs.speed = T.speed.duration;
        text = 'SPEED UP!';
        break;
      case 'damage':
        p.buffs.damage = T.damage.duration;
        text = 'DAMAGE UP!';
        break;
      default:
        p.buffs.shield = T.shield.duration;
        text = 'SHIELD!';
        break;
    }
    ps.text(p.x, p.y - 200, text, { color: col, size: 30, life: 1.0, vy: -80 });
    ps.stars(pk.x, pk.y - 30, 6, col);
    this.game.audio.play('pickup');
  }

  showBanner(text, dur, subOrColor, color) {
    // showBanner(text, dur, sub, color) - sub may be '' for no second line
    this.banner = { text, sub: dur !== undefined && typeof subOrColor === 'string' ? subOrColor : '', t: 0, dur, color: color || '#ffd93d' };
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

  // ---------- end of run ----------
  finish() {
    if (this.finished) return;
    this.finished = true;
    const g = this.game;
    const p = this.player;
    const result = {
      character: p.name, wave: this.waves.wave, kills: this.kills,
      maxCombo: p.maxCombo, time: Math.floor(this.time),
    };
    const rank = g.storage.addHighScore(result);
    g.scenes.go('gameover', Object.assign({ fighterId: this.pc.id, rank }, result));
  }

  // ---------- update ----------
  update(dt) {
    const g = this.game;
    const input = g.input;
    this.t += dt;

    if (input.menuPressed('mute')) g.audio.toggleSound();
    if (this.paused) { this.updatePause(); return; }

    if (this.over) {
      this.overT += dt; // real time, so this works during hit-pause and slow-mo
      if (this.overT >= 2.4 || (this.overT >= 1.2 && input.pointer.pressed)) { this.finish(); return; }
    } else {
      if (input.menuPressed('pause')) { this.openPause(); return; }
      this.player.sample(input); // every step, so presses during hit-pause are buffered
    }

    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.dur) this.banner = null;
    }
    if (this.focusT > 0) this.focusT -= dt;

    const focus = this.focus && this.focusT > 0 && this.enemies.includes(this.focus) ? this.focus : null;
    const frozen = this.camera.pause > 0;
    this.camera.update(dt);
    this.hud.update(dt, this.player, focus);
    if (frozen) return;

    let wdt = dt;
    if (this.slow > 0) { this.slow -= dt; wdt = dt * 0.35; }
    if (!this.over) this.time += dt;

    // build the next wave's sprite sheets one at a time while the banner is up
    if (this.warm.length && this.waves.state === 'intro') g.sprites.get(this.warm.shift());

    if (!this.over) this.waves.update(wdt, this.aliveCount());

    for (const e of this.enemies) e.think(wdt, this.aiWorld);
    for (const f of this.fighters) f.update(wdt);
    this.combat.update(wdt, this.fighters);

    // pickups
    for (const pk of this.pickups) {
      pk.update(wdt);
      if (!pk.dead && this.player.state !== 'ko' && rectsOverlap(pk.rect(), this.player.hurtbox())) {
        this.collect(pk);
        pk.dead = true;
      }
    }
    this.pickups = this.pickups.filter((pk) => !pk.dead);

    this.particles.update(wdt);

    // remove enemies that finished fading out
    let removed = false;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.state === 'ko' && e.koTime > 1.7) {
        this.tokens.release(e);
        this.enemies.splice(i, 1);
        removed = true;
      }
    }
    if (removed) this.rebuild();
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
    ctx.fillText('~ wave ' + this.waves.wave + ' ~', 640, 254);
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
    for (const pk of this.pickups) pk.render(ctx);
    for (const e of this.enemies) e.render(ctx);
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

    const focus = this.focus && this.focusT > 0 && this.enemies.includes(this.focus) ? this.focus : null;
    this.hud.render(ctx, {
      player: this.player,
      target: focus,
      wave: this.waves.wave,
      boss: this.waves.isBossWave,
      left: this.waves.toSpawn + this.aliveCount(),
      kills: this.kills,
      touch: this.game.touch.enabled,
    });

    // big banner (WAVE n, WAVE COMPLETE, K.O., DEFEATED)
    if (this.banner) {
      const b = this.banner;
      const k = easeOutBack(clamp(b.t / 0.3, 0, 1));
      const a = clamp((b.dur - b.t) / 0.3, 0, 1);
      const long = b.text.length > 9;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(640, 290);
      ctx.rotate(-0.05);
      ctx.scale(0.4 + 0.6 * k, 0.4 + 0.6 * k);
      ctx.font = '900 ' + (long ? 84 : 120) + 'px ' + font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 16;
      ctx.strokeStyle = theme.ink;
      ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, 0, 0);
      if (b.sub) {
        ctx.font = '900 32px ' + font;
        ctx.lineWidth = 8;
        ctx.strokeText(b.sub, 0, 78);
        ctx.fillStyle = '#fff';
        ctx.fillText(b.sub, 0, 78);
      }
      ctx.restore();
    }

    if (this.over) {
      const k = clamp((this.overT - 0.6) / 0.8, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,' + 0.5 * k + ')';
      ctx.fillRect(0, 0, 1280, 720);
    }
    if (this.paused) this.drawPause(ctx);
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
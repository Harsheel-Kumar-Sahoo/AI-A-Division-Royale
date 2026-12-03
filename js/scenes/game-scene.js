// game-scene.js - SURVIVAL mode (Play Survival > pick a fighter): endless waves of classmates with AI,
// attack tokens, pickups, between-wave upgrades, per-wave backgrounds, and a BOSS every 5th wave (cinematic
// entrance, big health bar, rage phase, reward on defeat). Also camera shake / hit-pause, HUD, pause menu, and
// the hand-off to the Game Over scene (stats + top-5 scores).
// Imports: Scene, CONFIG, utils, Camera, ParticleSystem, ProjectilePool, Player, Enemy, Boss, Pickup, Combat,
//          AttackTokens, WaveManager, Background, HUD. Exports: GameScene.

import { Scene } from '../core/scene-manager.js';
import { CONFIG } from '../config.js';
import { roundRectPath, pointInRect, clamp, easeOutBack, rectsOverlap, chance, rand, wrapText } from '../utils.js';
import { Camera } from '../core/camera.js';
import { ParticleSystem } from '../entities/particle.js';
import { ProjectilePool } from '../entities/projectile.js';
import { Player } from '../entities/player.js';
import { Enemy } from '../entities/enemy.js';
import { Boss } from '../entities/boss.js';
import { Pickup, rollDrop, PICKUP_INFO } from '../entities/pickup.js';
import { Combat } from '../systems/combat.js';
import { AttackTokens } from '../systems/ai.js';
import { WaveManager, applyUpgrade } from '../systems/wave-manager.js';
import { Background } from '../systems/backgrounds.js';
import { HUD } from '../ui/hud.js';

const PAUSE_ITEMS = ['Resume', 'Sound', 'Quit to Menu'];
const PAUSE_RECTS = PAUSE_ITEMS.map((_, i) => ({ x: 490, y: 290 + i * 74, w: 300, h: 58 }));
const MAX_PICKUPS = 8;
const TAU = Math.PI * 2;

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
    this.aiWorld = { player: this.player, tokens: this.tokens, combat: null };
    this.combat = new Combat({
      particles: this.particles, projectiles: this.projectiles, camera: this.camera, audio: g.audio,
      onKO: (a, t) => this.onKO(a, t),
      onHit: (a, t) => this.onHit(a, t),
    });
    this.aiWorld.combat = this.combat; // the boss needs it to land its charge and slam
    this.hud = new HUD();

    this.bg = null;
    this.bgName = '';
    this.bgFade = 0;

    this.t = 0;          // real time (UI animations)
    this.time = 0;       // play time
    this.kills = 0;
    this.slow = 0;
    this.banner = null;
    this.warm = [];      // sprite sheets still to be built during the wave banner
    this.focus = null;   // last normal enemy the player hit (shown in the HUD)
    this.focusT = 0;
    this.boss = null;
    this.cine = null;    // boss entrance cinematic
    this.rageShown = false;
    this.picksLeft = 0;
    this.paused = false;
    this.psel = 0;
    this.over = false;
    this.overT = 0;
    this.finished = false;

    this.waves = new WaveManager({
      roster, playerId: pc.id, diff: this.diff, settings: g.settings,
      onSpawn: (spec) => this.spawnEnemy(spec),
      onWaveStart: (n, boss, total, cast, bossChar) => this.onWaveStart(n, boss, total, cast, bossChar),
      onWaveClear: (n) => this.onWaveClear(n),
      onUpgrade: (n) => this.onUpgrade(n),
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
    this.picksLeft--;
    if (this.picksLeft > 0) { // boss reward: more than one pick
      this.game.scenes.push('upgrade', { wave: this.waves.wave, bonus: true });
      return;
    }
    this.waves.nextWave();
  }

  // ---------- background ----------
  setBackground(n) {
    const list = CONFIG.waves.backgrounds;
    const per = CONFIG.waves.wavesPerBackground;
    const name = list[Math.floor((n - 1) / per) % list.length];
    if (name === this.bgName) return;
    const first = !this.bgName;
    this.bg = new Background(name);
    this.bgName = name;
    if (!first) this.bgFade = 0.7;
  }

  // ---------- wave events ----------
  onWaveStart(n, boss, total, cast, bossChar) {
    this.warm = (bossChar ? [bossChar, ...cast] : cast).slice(); // build sprite sheets one per step while the banner is up
    this.setBackground(n);
    this.showBanner(
      boss ? 'BOSS WAVE ' + n : 'WAVE ' + n,
      boss ? bossChar.name + ' blocks the way!' : total + ' classmates incoming',
      CONFIG.waves.bannerTime,
      boss ? '#ff6b6b' : '#ffd93d'
    );
    this.game.audio.play(boss ? 'bossIntro' : 'waveStart');
  }

  onWaveClear(n) {
    this.projectiles.clear();
    this.showBanner('WAVE ' + n + ' COMPLETE!', 'Get ready to power up', CONFIG.waves.bannerTime, '#6ee7a8');
    this.game.audio.play('victory');
  }

  onUpgrade(n) {
    const bossWave = n % CONFIG.waves.bossEvery === 0;
    this.picksLeft = bossWave ? CONFIG.boss.reward.upgradePicks : 1;
    this.game.scenes.push('upgrade', { wave: n });
  }

  spawnEnemy(s) {
    if (s.boss) { this.spawnBoss(s); return; }
    const g = this.game;
    const sheet = g.sprites.get(s.character);
    const x = s.side < 0 ? 70 : 1210;
    const e = new Enemy(s.character, sheet, {
      x, facing: -s.side, team: 1,
      hpMul: s.hpMul, dmgMul: s.dmgMul,
      speedMul: this.diff.speedMul * rand(0.92, 1.08),
      scale: s.scale, diff: this.diff,
      world: this.world,
    });
    e.invuln = 0.5; // short flicker on arrival
    this.enemies.push(e);
    this.rebuild();
    this.particles.ring(x, e.y - 6, 90 * s.scale, { color: '#ffffff', life: 0.45, squash: 0.3 });
    this.particles.dust(x, e.y, 6);
  }

  spawnBoss(s) {
    const g = this.game;
    const sheet = g.sprites.get(s.character);
    const x = this.player.x < 640 ? 1000 : 280; // lands on the far side from the player
    const b = new Boss(s.character, sheet, {
      x, facing: x > this.player.x ? -1 : 1, team: 1,
      hpMul: s.hpMul, dmgMul: s.dmgMul,
      speedMul: CONFIG.boss.speedMul * this.diff.speedMul,
      scale: s.scale, diff: this.diff, world: this.world,
    });
    b.y = -340; // drops in from above during the cinematic
    this.boss = b;
    this.rageShown = false;
    this.enemies.push(b);
    this.rebuild();
    const phrase = s.character.catchphrase || 'Class is in session!';
    this.cine = { boss: b, t: 0, landed: false, text: '\u201C' + phrase + '\u201D' };
    this.banner = null;
    this.projectiles.clear();
  }

  rebuild() { this.fighters = [this.player, ...this.enemies]; }

  aliveCount() {
    let n = 0;
    for (const e of this.enemies) if (e.state !== 'ko') n++;
    return n;
  }

  bossFighter() { return this.boss && this.enemies.includes(this.boss) ? this.boss : null; }

  focusFighter() {
    const f = this.focus;
    return f && this.focusT > 0 && !f.isBoss && this.enemies.includes(f) ? f : null;
  }

  // ---------- boss entrance ----------
  updateCine(dt) {
    const c = this.cine;
    const E = CONFIG.boss.entrance;
    const b = c.boss;
    const input = this.game.input;
    c.t += dt;

    if (!c.landed) {
      const k = clamp(c.t / E.fall, 0, 1);
      b.y = -340 + (CONFIG.arena.floorY + 340) * k * k;
      if (k >= 1) {
        c.landed = true;
        b.y = CONFIG.arena.floorY;
        this.camera.shake(22, 0.7);
        this.particles.ring(b.x, b.y - 6, 360, { color: '#ffffff', life: 0.7, squash: 0.22, width: 14 });
        this.particles.ring(b.x, b.y - 6, 200, { color: '#ffb347', life: 0.5, squash: 0.22, width: 10 });
        this.particles.dust(b.x, b.y, 14);
        this.game.audio.play('special');
      }
    }

    const skip = input.menuPressed('confirm') || input.pointer.pressed || input.pressed('p1', 'punch');
    if (c.t >= E.duration || (c.t >= E.skipAfter && skip)) {
      this.cine = null;
      b.y = CONFIG.arena.floorY;
      b.cd = 1.2;
    }
  }

  // ---------- combat events ----------
  onHit(att, tgt) {
    if (att === this.player && tgt !== this.player && !tgt.isBoss) {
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
      this.showBanner('DEFEATED', '', 1.8, '#ff6b6b');
      return;
    }
    this.kills++;
    this.tokens.release(tgt);

    if (tgt.isBoss) {
      const R = CONFIG.boss.reward;
      const p = this.player;
      const heal = Math.round(p.maxHp * R.healFraction);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      this.slow = 1.3;
      this.camera.shake(24, 0.8);
      this.showBanner('BOSS DEFEATED!', tgt.name + ' is out cold!', 2.6, '#ffd93d');
      this.particles.text(p.x, p.y - 215, '+' + heal + ' HP', { color: '#6ee7a8', size: 32, life: 1.4, vy: -70 });
      for (let i = 0; i < R.drops; i++) this.addPickup(rollDrop(), tgt.x + (i - (R.drops - 1) / 2) * 56);
      g.audio.play('victory');
      return;
    }

    this.dropFor(tgt);
    if (this.aliveCount() === 0 && this.waves.toSpawn === 0) {
      this.slow = 0.5;
      this.showBanner('K.O.!', '', 1.0, '#ffd93d');
    }
  }

  dropFor(e) {
    if (chance(CONFIG.pickups.dropChance)) this.addPickup(rollDrop(), e.x);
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

  // sub may be '' for no second line
  showBanner(text, sub, dur, color) {
    this.banner = { text, sub: sub || '', t: 0, dur, color: color || '#ffd93d' };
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
      if (!this.cine) this.player.sample(input); // every step, so presses during hit-pause are buffered
    }

    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.dur) this.banner = null;
    }
    if (this.focusT > 0) this.focusT -= dt;
    if (this.bgFade > 0) this.bgFade -= dt;

    const frozen = this.camera.pause > 0;
    this.camera.update(dt);
    this.hud.update(dt, this.player, this.focusFighter(), this.bossFighter());
    if (frozen) return;

    let wdt = dt;
    if (this.slow > 0) { this.slow -= dt; wdt = dt * 0.35; }

    if (this.cine) { // boss entrance: the world waits
      this.updateCine(dt);
      this.particles.update(wdt);
      return;
    }

    if (!this.over) this.time += dt;

    // build the next wave's sprite sheets one at a time while the banner is up
    if (this.warm.length && this.waves.state === 'intro') g.sprites.get(this.warm.shift());

    if (!this.over) this.waves.update(wdt, this.aliveCount());

    for (const e of this.enemies) e.think(wdt, this.aiWorld);
    for (const f of this.fighters) f.update(wdt);
    this.combat.update(wdt, this.fighters);

    // the boss just enraged
    const b = this.boss;
    if (b && b.raged && !this.rageShown && b.state !== 'ko') {
      this.rageShown = true;
      this.showBanner('RAGE MODE!', b.name + ' is furious!', 1.8, '#ff3b3b');
    }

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
        if (e === this.boss) this.boss = null;
        this.enemies.splice(i, 1);
        removed = true;
      }
    }
    if (removed) this.rebuild();
  }

  // ---------- drawing ----------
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

  drawCine(ctx) {
    const c = this.cine;
    const E = CONFIG.boss.entrance;
    const b = c.boss;
    const theme = CONFIG.theme;
    const font = theme.font;

    // letterbox bars slide in and out
    const k = Math.min(clamp(c.t / 0.4, 0, 1), clamp((E.duration - c.t) / 0.35, 0, 1));
    const bar = 96 * k;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 1280, bar);
    ctx.fillRect(0, 720 - bar, 1280, bar);

    if (k > 0.9) { // name card in the bottom bar
      const cy = 720 - 48;
      ctx.beginPath();
      ctx.arc(120, cy, 36, 0, TAU);
      ctx.fillStyle = '#ff4d4d';
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(120, cy, 31, 0, TAU);
      ctx.clip();
      ctx.drawImage(b.ch.face, 89, cy - 31, 62, 62);
      ctx.restore();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '900 20px ' + font;
      ctx.fillStyle = '#ff6b6b';
      ctx.fillText('BOSS', 178, cy - 18);
      ctx.font = '900 40px ' + font;
      ctx.fillStyle = theme.yellow;
      ctx.fillText(b.name.toUpperCase(), 178, cy + 14);
      if (c.t >= E.skipAfter) {
        ctx.textAlign = 'right';
        ctx.font = '700 18px ' + font;
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillText(this.game.touch.enabled ? 'Tap to skip' : 'Enter / click to skip', 1230, cy);
      }
    }

    // speech bubble with the typed-out catchphrase
    const start = E.fall + 0.15;
    if (c.landed && c.t > start) {
      const chars = Math.floor((c.t - start) * E.typeSpeed);
      ctx.font = '900 28px ' + font;
      const lines = wrapText(ctx, c.text, 440);
      let widest = 0;
      for (const l of lines) widest = Math.max(widest, ctx.measureText(l).width);
      const lh = 34;
      const bw = Math.min(500, widest + 52);
      const bh = lines.length * lh + 30;
      const bx = clamp(b.x, bw / 2 + 20, 1260 - bw / 2);
      const bottom = b.y - CONFIG.sprite.tagOffset * b.scale - 34;
      const top = bottom - bh;

      const tailX = clamp(b.x, bx - bw / 2 + 30, bx + bw / 2 - 30);
      ctx.beginPath();
      ctx.moveTo(tailX - 14, bottom - 2);
      ctx.lineTo(tailX + 14, bottom - 2);
      ctx.lineTo(b.x, bottom + 22);
      ctx.closePath();
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = theme.ink;
      ctx.stroke();
      roundRectPath(ctx, bx - bw / 2, top, bw, bh, 18);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(tailX - 12, bottom - 6, 24, 8); // hides the border between bubble and tail

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = theme.ink;
      let remaining = chars;
      for (let i = 0; i < lines.length; i++) {
        const shown = lines[i].slice(0, Math.max(0, remaining));
        remaining -= lines[i].length + 1;
        ctx.fillText(shown, bx - bw / 2 + 26, top + 15 + i * lh + lh / 2);
      }
    }
  }

  render(ctx) {
    const cam = this.camera;
    const theme = CONFIG.theme;
    const font = theme.font;

    ctx.save();
    ctx.translate(cam.x, cam.y);
    this.bg.draw(ctx, this.player.x, this.t);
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

    // red screen glow while the boss is enraged
    const rb = this.bossFighter();
    if (rb && rb.raged && rb.state !== 'ko') {
      const a = 0.4 + 0.15 * Math.sin(this.t * 5);
      const g = ctx.createRadialGradient(640, 360, 280, 640, 360, 780);
      g.addColorStop(0, 'rgba(255,30,30,0)');
      g.addColorStop(1, 'rgba(255,30,30,' + a * 0.5 + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1280, 720);
    }

    if (!this.cine) {
      this.hud.render(ctx, {
        player: this.player,
        target: this.focusFighter(),
        bossFighter: this.bossFighter(),
        wave: this.waves.wave,
        bossWave: this.waves.isBossWave,
        left: this.waves.toSpawn + this.aliveCount(),
        kills: this.kills,
        touch: this.game.touch.enabled,
      });
    }

    // big banner (WAVE n, WAVE COMPLETE, BOSS DEFEATED, K.O., DEFEATED)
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

    if (this.cine) this.drawCine(ctx);

    if (this.bgFade > 0) { // quick fade-in when the background changes
      ctx.fillStyle = 'rgba(0,0,0,' + clamp(this.bgFade / 0.7, 0, 1) * 0.85 + ')';
      ctx.fillRect(0, 0, 1280, 720);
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
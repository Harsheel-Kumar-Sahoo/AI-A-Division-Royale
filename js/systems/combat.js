// combat.js - hit detection and damage resolution: melee hitboxes, projectiles, area specials, blocking,
// shield pickup, knockback, hit-stun chains, combos, special meter gain, and all the hit effects (stars,
// numbers, shake, hit-pause, sound). Fighters are told what happened via enterHurt / enterKO / guardBreak.
// Imports: CONFIG, utils. Exports: Combat.

import { CONFIG } from '../config.js';
import { rectsOverlap, sign, pick } from '../utils.js';

const C = CONFIG.combat;
const PROJECTILE_KINDS = ['book', 'chalk', 'plane'];

export class Combat {
  // o: { particles, projectiles, camera, audio, onKO(attacker, target), onHit(attacker, target, damage, killed) }
  constructor(o) {
    this.particles = o.particles;
    this.projectiles = o.projectiles;
    this.camera = o.camera;
    this.audio = o.audio;
    this.onKO = o.onKO || (() => {});
    this.onHit = o.onHit || (() => {});
    this.box = { x: 0, y: 0, w: 0, h: 0 };
  }

  // Attack hitbox in front of the fighter (reused object). Punches are high, kicks are low.
  hitbox(f) {
    const a = f.attack;
    const b = C.body;
    const s = f.scale;
    const kick = a.type === 'kick';
    const w = a.def.range * s;
    const bx = this.box;
    bx.w = w;
    bx.h = (kick ? b.kickH : b.punchH) * s;
    bx.y = f.y - (kick ? b.kickY : b.punchY) * s;
    bx.x = f.facing > 0 ? f.x + b.reach * s : f.x - b.reach * s - w;
    return bx;
  }

  update(dt, fighters) {
    for (const f of fighters) {
      if (f.state === 'ko') continue;
      if (f.state === 'attack' && f.attack) {
        this.updateAttack(f, fighters);
      } else if (f.state === 'special' && !f.specialFired && f.stateTime >= C.specialFireTime) {
        f.specialFired = true;
        this.doSpecial(f, fighters);
      }
    }
    this.updateProjectiles(dt, fighters);
    this.separate(dt, fighters);
  }

  updateAttack(f, all) {
    const a = f.attack;
    if (f.attackPhase() !== 'active') return;

    if (a.def.ranged) {
      if (!a.fired) {
        a.fired = true;
        this.spawnProjectile(f);
      }
      return;
    }

    const box = this.hitbox(f);
    for (const t of all) {
      if (t.team === f.team || t.state === 'ko' || a.hit.has(t)) continue;
      if (!rectsOverlap(box, t.hurtbox())) continue;
      const landed = this.applyHit(f, t, {
        base: f.damage * a.def.damage,
        kb: a.def.knockback,
        kind: 'melee',
        sfx: a.type,
      });
      if (landed) {
        a.hit.add(t);
        a.connected = true;
      }
    }
  }

  spawnProjectile(f) {
    const cls = f.cls;
    const s = f.scale;
    this.projectiles.spawn({
      x: f.x + f.facing * 34 * s,
      y: f.y - 95 * s,
      vx: f.facing * (cls.projectileSpeed || 600),
      owner: f,
      damage: cls.projectileDamage || 8,
      kind: pick(PROJECTILE_KINDS),
    });
    if (this.audio) this.audio.play('swing');
  }

  updateProjectiles(dt, fighters) {
    this.projectiles.update(dt);
    for (const p of this.projectiles.list) {
      if (!p.active) continue;
      const box = this.projectiles.rectOf(p);
      for (const t of fighters) {
        if (t.team === p.owner.team || t.state === 'ko') continue;
        if (!rectsOverlap(box, t.hurtbox())) continue;
        const landed = this.applyHit(p.owner, t, {
          base: p.damage, kb: 'light', kind: 'projectile', fromX: p.x, sfx: 'hit',
        });
        if (landed) { p.active = false; break; }
      }
    }
  }

  // Area attack around the caster (Stage 5 gives every class its own look). Ignores blocking.
  doSpecial(f, all) {
    const sp = f.cls.special;
    const s = f.scale;
    const r = sp.radius * s;
    const ps = this.particles;

    ps.ring(f.x, f.y - 6, r, { color: '#fff7c2', life: 0.5, squash: 0.28, width: 12 });
    ps.ring(f.x, f.y - 6, r * 0.7, { color: '#ffd93d', life: 0.4, squash: 0.28, width: 8 });
    ps.dust(f.x, f.y, 10);
    ps.stars(f.x, f.y - 80 * s, 8, '#ffd93d');
    ps.text(f.x, f.y - 205 * s, sp.name.toUpperCase() + '!', { color: '#ffd93d', size: 34, life: 1.1, vy: -60 });
    this.camera.shake(sp.shake, 0.55);
    this.camera.hitPause(0.1);
    if (this.audio) this.audio.play('special');

    for (const t of all) {
      if (t.team === f.team || t.state === 'ko') continue;
      if (Math.abs(t.x - f.x) > r || Math.abs(t.y - f.y) > C.specialReachY) continue;
      this.applyHit(f, t, { base: sp.damage, kb: 'heavy', kind: 'special', launch: true, sfx: 'kick' });
    }
  }

  // Resolves one hit. Returns false if it was ignored (target invulnerable), true otherwise (hit or blocked).
  // info: { base, kb: 'light'|'heavy', kind: 'melee'|'projectile'|'special', sfx, fromX?, launch? }
  applyHit(att, tgt, info) {
    if (tgt.state === 'ko' || tgt.isInvulnerable()) return false;

    const srcX = info.fromX !== undefined ? info.fromX : att.x;
    const dir = sign(tgt.x - srcX) || att.facing;
    const sc = tgt.scale;
    const px = tgt.x - dir * 14 * sc;
    const py = tgt.y - (info.kind === 'special' ? 70 : 100) * sc;
    const ps = this.particles;

    // ---- shield pickup: absorbs everything ----
    if (tgt.buffs.shield > 0) {
      tgt.blockFlash = 0.12;
      ps.sparks(px, py, 6, '#9ad1ff');
      ps.text(px, py - 30, 'SHIELD', { color: '#9ad1ff', size: 20 });
      this.camera.shake(2, 0.1);
      if (this.audio) this.audio.play('block');
      return true;
    }

    const bonus = Math.min(C.comboBonusMax, att.combo * C.comboBonusPerHit);
    const raw = info.base * att.damageMult() * (1 + bonus);
    const defMul = tgt.cls.defense * tgt.defMul;

    // ---- blocked (only from the front, never against specials) ----
    const blocked = info.kind !== 'special' && tgt.state === 'block' && (srcX - tgt.x) * tgt.facing > 0;
    if (blocked) {
      const red = Math.min(0.95, C.blockReduction + (tgt.cls.blockBonus || 0));
      const dmg = Math.max(1, Math.round(raw * defMul * (1 - red)));
      tgt.hp = Math.max(1, tgt.hp - dmg); // chip damage can never kill
      tgt.stamina -= raw * (tgt.cls.blockBonus ? 0.6 : 0.9);
      tgt.vx = dir * 150;
      tgt.blockFlash = 0.12;
      att.addMeter(C.specialGainOnHit * 0.4);
      tgt.addMeter(C.specialGainOnHurt * 0.4);
      ps.sparks(px, py, 6, '#9ad1ff');
      ps.text(px, py - 30, String(dmg), { color: '#9ad1ff', size: 20 });
      this.camera.shake(2, 0.1);
      if (this.audio) this.audio.play('block');
      this.onHit(att, tgt, dmg, false);
      if (tgt.stamina <= 0) tgt.guardBreak();
      return true;
    }

    // ---- clean hit ----
    const dmg = Math.max(1, Math.round(raw * defMul));
    tgt.hp -= dmg;
    tgt.flash = 0.1;

    att.combo += 1;
    att.comboTimer = C.comboWindow;
    if (att.combo > att.maxCombo) att.maxCombo = att.combo;
    tgt.combo = 0;
    tgt.comboTimer = 0;
    att.addMeter(C.specialGainOnHit);
    tgt.addMeter(C.specialGainOnHurt);

    tgt.hitChain = tgt.state === 'hurt' ? tgt.hitChain + 1 : 1;
    let kb = info.kb;
    let launch = !!info.launch;
    if (tgt.hitChain >= C.maxChain) { kb = 'heavy'; launch = true; }
    const power = C.knockback[kb];
    const heavy = kb === 'heavy';

    const killed = tgt.hp <= 0;
    if (killed) {
      tgt.enterKO(dir * Math.max(power, 380), -320);
    } else {
      tgt.enterHurt(launch ? C.hitStun * 1.4 : C.hitStun, dir * power, launch ? -300 : heavy ? -140 : 0);
    }

    // effects
    ps.stars(px, py, heavy || killed ? 6 : 3, heavy ? '#ffd93d' : '#ffffff');
    ps.sparks(px, py, 8, '#ffe9a8');
    const color = tgt.team === 0 ? '#ff6b6b' : att.combo >= 3 || heavy ? '#ffd93d' : '#ffffff';
    ps.text(px, py - 40, String(dmg), { color, size: 24 + Math.min(dmg, 40) * 0.5 });
    this.camera.shake(C.shake[kb] * (killed ? 1.6 : 1), heavy || killed ? 0.3 : 0.15);
    this.camera.hitPause(killed ? 0.12 : heavy ? C.hitPause * 1.5 : C.hitPause);
    if (this.audio) this.audio.play(killed ? 'ko' : info.sfx || 'hit');

    this.onHit(att, tgt, dmg, killed);
    if (killed) this.onKO(att, tgt);
    return true;
  }

  // Keeps grounded fighters from standing exactly on top of each other.
  separate(dt, fighters) {
    for (let i = 0; i < fighters.length; i++) {
      for (let j = i + 1; j < fighters.length; j++) {
        const a = fighters[i];
        const b = fighters[j];
        if (a.state === 'ko' || b.state === 'ko' || !a.onGround || !b.onGround) continue;
        const dx = b.x - a.x;
        const min = 40 * Math.max(a.scale, b.scale);
        if (Math.abs(dx) >= min) continue;
        const dir = dx === 0 ? (i % 2 ? 1 : -1) : sign(dx);
        const push = (min - Math.abs(dx)) * Math.min(1, dt * 8) * 0.5;
        a.x -= dir * push;
        b.x += dir * push;
      }
    }
  }
}
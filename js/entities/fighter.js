// fighter.js - base class for every combatant (player, wave enemies, later bosses):
// movement + physics, state machine (idle/walk/jump/attack/block/hurt/special/ko), input buffer, stamina,
// special meter, pickup buffs (speed / damage / shield) and sprite animation. Damage is resolved by
// systems/combat.js; this class only changes its own state when told to (enterHurt, enterKO, guardBreak).
// Imports: CONFIG, utils, SpriteAnimator, drawCharacter. Exports: Fighter.

import { CONFIG } from '../config.js';
import { approach, clamp } from '../utils.js';
import { SpriteAnimator } from '../systems/sprite-animator.js';
import { drawCharacter } from '../systems/draw-character.js';

const C = CONFIG.combat;
const A = CONFIG.arena;
const FRICTION = { hurt: 700, attack: 1400, special: 1800, ko: 600, block: 2600 };
const TAU = Math.PI * 2;

export class Fighter {
  // character = roster entry, sheet = sprite sheet from SpriteFactory
  // opts: { x, facing, team, scale, hpMul, dmgMul, speedMul, world: { audio, particles, camera } }
  constructor(character, sheet, opts = {}) {
    this.ch = character;
    this.sheet = sheet;
    this.cls = CONFIG.classes[character.className];
    this.name = character.name;
    this.color = character.color;
    this.team = opts.team || 0;
    this.scale = opts.scale || 1;
    this.world = opts.world || {};
    this.an = new SpriteAnimator();

    // multipliers (waves and upgrades change these)
    this.dmgMul = opts.dmgMul || 1;
    this.speedMul = opts.speedMul || 1;
    this.defMul = 1;
    this.meterGain = 1;
    this.maxHp = Math.round(this.cls.hp * (opts.hpMul || 1));
    this.damage = this.cls.damage;
    this.speed = this.cls.speed;
    this.jumpV = this.cls.jump;

    // pickup buffs: seconds remaining
    this.buffs = { speed: 0, damage: 0, shield: 0 };

    this.buf = { punch: 0, kick: 0, special: 0, jump: 0 };
    this.intent = { moveX: 0, block: false };
    this.maxCombo = 0;
    this.fadeOnKO = false;
    this.keepFacing = false; // true = AI controls facing (moving backwards does not turn the fighter around)
    this.aura = null;        // css colour of a pulsing ring under the feet (elite enemies)
    this.showTag = true;
    this.tagSize = this.scale > 1 ? 20 : 16;
    this.hurtRect = { x: 0, y: 0, w: 0, h: 0 };

    this.reset(opts.x === undefined ? 640 : opts.x, opts.facing || 1);
  }

  reset(x, facing) {
    this.x = x;
    this.y = A.floorY;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing || 1;
    this.onGround = true;
    this.hp = this.maxHp;
    this.stamina = C.blockStaminaMax;
    this.meter = 0;
    this.state = 'idle';
    this.stateTime = 0;
    this.attack = null;
    this.stun = 0;
    this.hitChain = 0;
    this.invuln = 0;
    this.flash = 0;
    this.blockFlash = 0;
    this.blockLock = false;
    this.combo = 0;
    this.comboTimer = 0;
    this.specialFired = false;
    this.koTime = 0;
    this.time = 0;
    for (const k in this.buf) this.buf[k] = 0;
    for (const k in this.buffs) this.buffs[k] = 0;
    this.an.play('idle', { restart: true });
  }

  // ---------- queries ----------
  get alive() { return this.state !== 'ko'; }

  isInvulnerable() {
    return this.invuln > 0 || this.state === 'special' || this.state === 'ko';
  }

  moveMul() { return this.speedMul * (this.buffs.speed > 0 ? CONFIG.pickups.types.speed.mult : 1); }
  damageMult() { return this.dmgMul * (this.buffs.damage > 0 ? CONFIG.pickups.types.damage.mult : 1); }

  // Body rectangle used as the target for hits (reused object).
  hurtbox() {
    const r = this.hurtRect;
    const s = this.scale;
    r.w = C.body.w * s;
    r.h = C.body.h * s;
    r.x = this.x - r.w / 2;
    r.y = this.y - r.h;
    return r;
  }

  attackPhase() {
    const a = this.attack;
    if (!a) return 'none';
    if (a.t < a.startup) return 'startup';
    if (a.t < a.startup + a.active) return 'active';
    return 'recovery';
  }

  // ---------- commands ----------
  // action: 'punch' | 'kick' | 'special' | 'jump'. The press is remembered for a short time (input buffer).
  press(action) { this.buf[action] = C.bufferTime; }

  setState(s) {
    if (this.state !== s) {
      this.state = s;
      this.stateTime = 0;
    }
  }

  addMeter(n) { this.meter = clamp(this.meter + n * this.meterGain, 0, C.specialMax); }

  startAttack(kind) {
    const type = kind === 'kick' && this.cls.ranged ? 'throw' : kind;
    const def = C.attacks[type];
    const mul = clamp(this.cls.attackCooldown / 0.4, 0.5, 1.3);
    const total = (def.startup + def.active + def.recovery) * mul;
    this.attack = {
      type, def, t: 0, total,
      startup: def.startup * mul, active: def.active * mul,
      hit: new Set(), fired: false, connected: false,
    };
    this.setState('attack');
    this.stateTime = 0;
    if (this.onGround) this.vx = this.facing * (C.lunge[type] || 0);
    this.an.play(type, { fit: total });
    if (this.world.audio) this.world.audio.play('swing');
  }

  startSpecial() {
    this.meter = 0;
    this.attack = null;
    this.specialFired = false;
    this.vx = 0;
    this.setState('special');
    this.stateTime = 0;
    this.an.play('special', { fit: C.specialDuration });
    if (this.world.audio) this.world.audio.play('swing');
  }

  // Called by combat when a hit lands (not blocked)
  enterHurt(stun, vx, vy) {
    this.attack = null;
    this.state = 'hurt';
    this.stateTime = 0;
    this.stun = stun;
    this.vx = vx;
    if (vy) { this.vy = vy; this.onGround = false; }
    this.an.play('hurt', { fit: stun });
  }

  enterKO(vx, vy) {
    this.attack = null;
    this.state = 'ko';
    this.stateTime = 0;
    this.koTime = 0;
    this.hp = 0;
    this.vx = vx;
    this.vy = vy;
    this.onGround = false;
    this.an.play('ko', { fit: 0.9 });
  }

  guardBreak() {
    this.stamina = 0;
    this.blockLock = true;
    this.enterHurt(C.guardBreakStun, -this.facing * 200, 0);
    const w = this.world;
    if (w.audio) w.audio.play('hit');
    if (w.camera) w.camera.shake(6, 0.2);
    if (w.particles) {
      w.particles.text(this.x, this.y - 170 * this.scale, 'GUARD BREAK!', { color: '#ff9f43', size: 26, life: 1.0 });
      w.particles.stars(this.x, this.y - 100 * this.scale, 5, '#ff9f43');
    }
  }

  // ---------- update ----------
  update(dt) {
    this.time += dt;
    for (const k in this.buf) if (this.buf[k] > 0) this.buf[k] -= dt;
    for (const k in this.buffs) if (this.buffs[k] > 0) this.buffs[k] -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.flash > 0) this.flash -= dt;
    if (this.blockFlash > 0) this.blockFlash -= dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    if (this.state === 'block') {
      this.stamina -= C.blockStaminaDrain * dt;
    } else if (this.state !== 'ko' && this.stamina < C.blockStaminaMax) {
      this.stamina = Math.min(C.blockStaminaMax, this.stamina + C.blockStaminaRegen * dt);
    }
    if (this.blockLock && this.stamina >= C.blockUnlockStamina) this.blockLock = false;

    switch (this.state) {
      case 'ko':
        this.koTime += dt;
        this.friction(dt, FRICTION.ko);
        break;
      case 'hurt':
        this.stateTime += dt;
        this.friction(dt, FRICTION.hurt);
        if (this.stateTime >= this.stun && this.onGround) {
          this.invuln = C.invincibility;
          this.hitChain = 0;
          this.setState('idle');
        }
        break;
      case 'special':
        this.stateTime += dt;
        this.friction(dt, FRICTION.special);
        if (this.stateTime >= C.specialDuration) this.setState(this.onGround ? 'idle' : 'jump');
        break;
      case 'attack':
        this.updateAttack(dt);
        break;
      default:
        this.updateFree(dt);
    }

    this.integrate(dt);
    this.pickAnimation();
    this.an.update(dt);
    if (this.state === 'jump') this.an.frame = this.vy < 0 ? 0 : 1;
  }

  friction(dt, ground) {
    this.vx = approach(this.vx, 0, (this.onGround ? ground : 350) * dt);
  }

  updateAttack(dt) {
    const a = this.attack;
    this.stateTime += dt;
    a.t += dt;
    this.friction(dt, FRICTION.attack);

    // Once a hit has landed, the recovery can be cancelled into the next attack (combos)
    if (a.connected && a.t >= a.startup + a.active) {
      if (this.buf.punch > 0) { this.buf.punch = 0; this.startAttack('punch'); return; }
      if (this.buf.kick > 0) { this.buf.kick = 0; this.startAttack('kick'); return; }
    }
    if (a.t >= a.total) {
      this.attack = null;
      this.setState(this.onGround ? 'idle' : 'jump');
    }
  }

  updateFree(dt) {
    const it = this.intent;
    const w = this.world;

    // Holding block until the stamina is gone is a guard break
    if (this.state === 'block' && this.stamina <= 0) {
      this.guardBreak();
      return;
    }

    // Blocking: stand still, hold the shield up
    const wantBlock = it.block && this.onGround && !this.blockLock && this.stamina > 0;
    if (wantBlock) {
      this.setState('block');
      this.friction(dt, FRICTION.block);
      return;
    }
    if (this.state === 'block') this.setState('idle');

    // Movement
    const mx = it.moveX;
    const target = mx * this.speed * this.moveMul();
    this.vx = approach(this.vx, target, (this.onGround ? 3600 : 2000) * dt);
    if (!this.keepFacing && Math.abs(mx) > 0.15) this.facing = mx > 0 ? 1 : -1;

    // Jump
    if (this.buf.jump > 0 && this.onGround) {
      this.buf.jump = 0;
      this.vy = -this.jumpV;
      this.onGround = false;
      this.y -= 1;
      if (w.audio) w.audio.play('jump');
      if (w.particles) w.particles.dust(this.x, this.y, 4);
    }

    // Special
    if (this.buf.special > 0) {
      this.buf.special = 0;
      if (this.meter >= C.specialMax) { this.startSpecial(); return; }
      if (w.audio && this.team === 0) w.audio.play('deny');
    }

    // Attacks
    if (this.buf.punch > 0) { this.buf.punch = 0; this.startAttack('punch'); return; }
    if (this.buf.kick > 0) { this.buf.kick = 0; this.startAttack('kick'); return; }

    if (!this.onGround) this.setState('jump');
    else if (Math.abs(mx) > 0.15 && Math.abs(this.vx) > 20) this.setState('walk');
    else this.setState('idle');
  }

  integrate(dt) {
    const w = this.world;
    this.vy += A.gravity * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (this.y >= A.floorY && this.vy >= 0) {
      if (!this.onGround && this.vy > 350) {
        if (w.particles) w.particles.dust(this.x, A.floorY, 5);
        if (w.audio) w.audio.play('land');
      }
      this.y = A.floorY;
      this.vy = 0;
      this.onGround = true;
    } else if (this.y < A.floorY) {
      this.onGround = false;
    }

    const lo = A.boundsLeft + 28;
    const hi = A.boundsRight - 28;
    if (this.x < lo) { this.x = lo; if (this.vx < 0) this.vx = 0; }
    if (this.x > hi) { this.x = hi; if (this.vx > 0) this.vx = 0; }
  }

  // States that start their own animation (attack, hurt, ko, special) are handled where they begin.
  pickAnimation() {
    switch (this.state) {
      case 'idle': this.an.play('idle'); break;
      case 'walk': this.an.play('walk'); break;
      case 'jump': this.an.play('jump'); break;
      case 'block': this.an.play('block'); break;
      default: break;
    }
  }

  // ---------- drawing ----------
  render(ctx) {
    let alpha = 1;
    if (this.invuln > 0) alpha = Math.floor(this.invuln * 24) % 2 ? 0.4 : 1;
    if (this.fadeOnKO && this.state === 'ko') alpha = clamp(1 - (this.koTime - 1.0) / 0.6, 0, 1);
    if (alpha <= 0) return;
    const s = this.scale;
    const alive = this.state !== 'ko';

    // pulsing ring under the feet (elite enemies)
    if (this.aura && alive) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.25 * pulse;
      ctx.strokeStyle = this.aura;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(this.x, A.floorY + 2, 52 * s, 12 * s, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    let flash = null;
    if (this.flash > 0) flash = 'rgba(255,255,255,0.7)';
    else if (this.state === 'special' && Math.floor(this.time * 20) % 2) flash = 'rgba(255,217,61,0.4)';
    else if (this.blockFlash > 0) flash = 'rgba(120,190,255,0.35)';

    drawCharacter(ctx, this.sheet, this.an, this.x, this.y, {
      facing: this.facing,
      scale: s,
      alpha,
      flash,
      groundY: A.floorY,
      name: this.name,
      color: this.color,
      tag: this.showTag && alive,
      tagSize: this.tagSize,
    });

    // shield bubble (blinks when about to run out)
    if (this.buffs.shield > 0 && alive) {
      const blink = this.buffs.shield < 1.5 && Math.floor(this.time * 10) % 2;
      if (!blink) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.x, this.y - 78 * s, 72 * s, 0, TAU);
        ctx.fillStyle = 'rgba(120,190,255,0.16)';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(154,209,255,0.85)';
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}
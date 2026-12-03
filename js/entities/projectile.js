// projectile.js - pooled thrown objects (books, chalk, paper planes) used by the Thrower class, ranged enemies,
// the boss barrage and the Book Storm special (falling books). Movement + drawing live here, hit detection lives
// in systems/combat.js.
// Imports: CONFIG, utils. Exports: ProjectilePool.

import { CONFIG } from '../config.js';
import { roundRectPath } from '../utils.js';

const INK = CONFIG.theme.ink;

function makeProjectile() {
  return { active: false, kind: 'book', x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, t: 0, life: 2.5, damage: 0, owner: null, w: 26, h: 22 };
}

export class ProjectilePool {
  constructor(size) {
    this.list = [];
    for (let i = 0; i < size; i++) this.list.push(makeProjectile());
    this.box = { x: 0, y: 0, w: 0, h: 0 };
  }

  // o: { x, y, vx, vy, kind, owner, damage }
  spawn(o) {
    for (const p of this.list) {
      if (p.active) continue;
      p.active = true;
      p.kind = o.kind || 'book';
      p.x = o.x; p.y = o.y;
      p.vx = o.vx; p.vy = o.vy || 0;
      p.rot = 0;
      p.vr = p.kind === 'plane' ? 0 : (o.vx < 0 ? -1 : 1) * 14;
      p.t = 0;
      p.life = 2.5;
      p.damage = o.damage;
      p.owner = o.owner;
      return p;
    }
    return null; // pool exhausted
  }

  // Rectangle used for collision (reused object, do not keep it)
  rectOf(p) {
    const b = this.box;
    b.w = p.w; b.h = p.h;
    b.x = p.x - p.w / 2;
    b.y = p.y - p.h / 2;
    return b;
  }

  clear() { for (const p of this.list) p.active = false; }

  update(dt) {
    const floor = CONFIG.arena.floorY;
    for (const p of this.list) {
      if (!p.active) continue;
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.kind === 'plane') p.y += Math.sin(p.t * 14) * 40 * dt;
      if (p.t > p.life || p.x < -60 || p.x > CONFIG.view.width + 60) p.active = false;
      if (p.vy > 200 && p.y > floor + 4) p.active = false; // falling books vanish when they reach the floor
    }
  }

  render(ctx) {
    ctx.lineJoin = 'round';
    for (const p of this.list) {
      if (!p.active) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.kind === 'plane') {
        if (p.vx < 0) ctx.scale(-1, 1);
        ctx.beginPath();
        ctx.moveTo(-14, -7); ctx.lineTo(17, 0); ctx.lineTo(-14, 7); ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-8, 0); ctx.lineTo(17, 0);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (p.kind === 'chalk') {
        ctx.rotate(p.rot);
        roundRectPath(ctx, -12, -4, 24, 8, 3);
        ctx.fillStyle = '#fffdf2';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = INK;
        ctx.stroke();
      } else {
        ctx.rotate(p.rot);
        roundRectPath(ctx, -13, -10, 26, 20, 3);
        ctx.fillStyle = '#d94f4f';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = INK;
        ctx.stroke();
        ctx.fillStyle = '#fff6dc';
        ctx.fillRect(-10, 5, 20, 3);
      }
      ctx.restore();
    }
  }
}
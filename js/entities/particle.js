// particle.js - pooled visual effects drawn in world space: impact stars, sparks, dust, shockwave rings and
// floating text (damage numbers, labels). One fixed pool, no allocations during play.
// Imports: CONFIG, utils. Exports: ParticleSystem.

import { CONFIG } from '../config.js';
import { rand, easeOutCubic } from '../utils.js';

const TAU = Math.PI * 2;
const INK = CONFIG.theme.ink;

function makeParticle() {
  return {
    active: false, kind: '', x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0,
    t: 0, max: 1, size: 1, grow: 0, rot: 0, vr: 0, color: '#fff', text: '', squash: 1, maxR: 0,
  };
}

export class ParticleSystem {
  constructor(size) {
    this.list = [];
    for (let i = 0; i < size; i++) this.list.push(makeParticle());
    this.cursor = 0;
  }

  _alloc() {
    const n = this.list.length;
    for (let i = 0; i < n; i++) {
      const k = (this.cursor + i) % n;
      if (!this.list[k].active) {
        this.cursor = (k + 1) % n;
        return this.list[k];
      }
    }
    const p = this.list[this.cursor]; // pool full: recycle one
    this.cursor = (this.cursor + 1) % n;
    return p;
  }

  emit(kind, x, y, o) {
    const p = this._alloc();
    p.active = true;
    p.kind = kind;
    p.x = x; p.y = y; p.t = 0;
    p.vx = o.vx || 0; p.vy = o.vy || 0;
    p.g = o.g || 0; p.drag = o.drag || 0;
    p.max = o.life || 0.5;
    p.size = o.size || 8; p.grow = o.grow || 0;
    p.rot = o.rot || 0; p.vr = o.vr || 0;
    p.color = o.color || '#fff';
    p.text = o.text || '';
    p.squash = o.squash === undefined ? 1 : o.squash;
    p.maxR = o.maxR || 0;
    return p;
  }

  // ---- ready-made effects ----
  stars(x, y, n, color = '#fff') {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(180, 420);
      this.emit('star', x, y, {
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80, g: 500, drag: 3,
        life: rand(0.35, 0.55), size: rand(9, 16), vr: rand(-12, 12), rot: rand(0, TAU), color,
      });
    }
  }

  sparks(x, y, n, color = '#ffe9a8') {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(250, 600);
      this.emit('spark', x, y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, drag: 4, life: rand(0.15, 0.3), size: 3, color });
    }
  }

  dust(x, y, n) {
    for (let i = 0; i < n; i++) {
      this.emit('dust', x + rand(-14, 14), y, {
        vx: rand(-90, 90), vy: rand(-60, -10), drag: 2, life: rand(0.35, 0.6), size: rand(8, 14), grow: 20,
        color: '#e2d6b8',
      });
    }
  }

  text(x, y, str, o = {}) {
    this.emit('text', x, y, {
      vx: rand(-20, 20), vy: o.vy === undefined ? -110 : o.vy, drag: 2,
      life: o.life || CONFIG.combat.damageNumberLife, size: o.size || 28, color: o.color || '#fff', text: String(str),
    });
  }

  ring(x, y, maxR, o = {}) {
    this.emit('ring', x, y, {
      life: o.life || 0.45, maxR, size: o.width || 8, color: o.color || '#fff', squash: o.squash === undefined ? 1 : o.squash,
    });
  }

  clear() { for (const p of this.list) p.active = false; }

  update(dt) {
    for (const p of this.list) {
      if (!p.active) continue;
      p.t += dt;
      if (p.t >= p.max) { p.active = false; continue; }
      if (p.drag) {
        const k = 1 / (1 + p.drag * dt);
        p.vx *= k;
        p.vy *= k;
      }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.size += p.grow * dt;
    }
  }

  render(ctx) {
    const font = CONFIG.theme.font;
    for (const p of this.list) {
      if (!p.active) continue;
      const u = p.t / p.max;
      ctx.save();
      switch (p.kind) {
        case 'star': {
          ctx.globalAlpha = 1 - u * u;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const r = p.size * (1 - 0.4 * u);
          ctx.beginPath();
          for (let i = 0; i < 10; i++) {
            const rr = i % 2 === 0 ? r : r * 0.45;
            const a = (i / 10) * TAU - Math.PI / 2;
            if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
            else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
          }
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = INK;
          ctx.stroke();
          break;
        }
        case 'spark':
          ctx.globalAlpha = 1 - u;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
          ctx.stroke();
          break;
        case 'dust':
          ctx.globalAlpha = 0.5 * (1 - u);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, p.size), 0, TAU);
          ctx.fill();
          break;
        case 'text': {
          const s = p.size * (1 + 0.6 * Math.max(0, 1 - u * 6));
          ctx.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1;
          ctx.font = '900 ' + Math.round(s) + 'px ' + font;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = s * 0.26;
          ctx.strokeStyle = INK;
          ctx.strokeText(p.text, p.x, p.y);
          ctx.fillStyle = p.color;
          ctx.fillText(p.text, p.x, p.y);
          break;
        }
        case 'ring': {
          const r = Math.max(1, p.maxR * easeOutCubic(u));
          ctx.globalAlpha = 1 - u;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, p.size * (1 - u));
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, r, r * p.squash, 0, 0, TAU);
          ctx.stroke();
          break;
        }
        default:
          break;
      }
      ctx.restore();
    }
  }
}
// pickup.js - items dropped by defeated enemies: samosa / apple (health), energy drink (speed),
// notebook (damage), shield. They pop out, land, bob, blink before vanishing, and are drawn with
// canvas shapes (no images). Collection is handled by the game scene.
// Imports: CONFIG, utils. Exports: Pickup, rollDrop, PICKUP_INFO.

import { CONFIG } from '../config.js';
import { rand, clamp, roundRectPath } from '../utils.js';

const INK = CONFIG.theme.ink;
const TAU = Math.PI * 2;

export const PICKUP_INFO = {
  health: { color: '#6ee7a8' },
  speed:  { color: '#4aa3ff' },
  damage: { color: '#ffb347' },
  shield: { color: '#9ad1ff' },
};

// Picks a pickup type using the weights in CONFIG.pickups.weights
export function rollDrop() {
  const w = CONFIG.pickups.weights;
  let total = 0;
  for (const k in w) total += w[k];
  let r = Math.random() * total;
  for (const k in w) {
    r -= w[k];
    if (r <= 0) return k;
  }
  return 'health';
}

export class Pickup {
  constructor(type, x) {
    this.type = type;
    this.x = x;
    this.y = CONFIG.arena.floorY - 90;
    this.vx = rand(-70, 70);
    this.vy = -380;
    this.life = CONFIG.pickups.lifetime;
    this.t = 0;
    this.dead = false;
    this.landed = false;
    this.variant = Math.random() < 0.5 ? 'samosa' : 'apple';
    this.box = { x: 0, y: 0, w: 44, h: 50 };
  }

  update(dt) {
    this.t += dt;
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    if (this.landed) return;
    this.vy += 2000 * dt;
    this.x = clamp(this.x + this.vx * dt, CONFIG.arena.boundsLeft + 30, CONFIG.arena.boundsRight - 30);
    this.y += this.vy * dt;
    const floor = CONFIG.arena.floorY;
    if (this.y >= floor && this.vy > 0) {
      this.y = floor;
      if (this.vy > 150) {
        this.vy = -this.vy * 0.4;
      } else {
        this.vy = 0;
        this.vx = 0;
        this.landed = true;
      }
    }
  }

  // Collision rectangle (reused object)
  rect() {
    this.box.x = this.x - 22;
    this.box.y = this.y - 46;
    return this.box;
  }

  render(ctx) {
    if (this.life < 3 && Math.floor(this.t * 8) % 2) return; // blink when about to vanish
    const bob = this.landed ? Math.sin(this.t * 4) * 4 : 0;
    const col = PICKUP_INFO[this.type].color;

    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(this.x, CONFIG.arena.floorY + 2, 16, 5, 0, 0, TAU);
    ctx.fill();

    ctx.translate(this.x, this.y - 24 + bob);
    ctx.globalAlpha = 0.35 + 0.15 * Math.sin(this.t * 6);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;

    switch (this.type) {
      case 'health':
        if (this.variant === 'samosa') {
          ctx.beginPath();
          ctx.moveTo(-17, 12); ctx.lineTo(17, 12); ctx.lineTo(0, -16);
          ctx.closePath();
          ctx.fillStyle = '#e0a040';
          ctx.fill();
          ctx.stroke();
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-9, 3); ctx.lineTo(9, 3);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 2, 14, 0, TAU);
          ctx.fillStyle = '#e63946';
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(6, -13, 6, 3, -0.5, 0, TAU);
          ctx.fillStyle = '#4cd964';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, -11); ctx.lineTo(1, -18);
          ctx.stroke();
        }
        break;
      case 'speed':
        roundRectPath(ctx, -9, -16, 18, 32, 4);
        ctx.fillStyle = '#2a9df4';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#cfd8dc';
        ctx.fillRect(-8, -15, 16, 5);
        ctx.beginPath();
        ctx.moveTo(2, -6); ctx.lineTo(-4, 4); ctx.lineTo(0, 4); ctx.lineTo(-2, 12); ctx.lineTo(5, 1); ctx.lineTo(1, 1);
        ctx.closePath();
        ctx.fillStyle = '#fff';
        ctx.fill();
        break;
      case 'damage':
        roundRectPath(ctx, -13, -16, 26, 32, 3);
        ctx.fillStyle = '#ff9f1c';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff6dc';
        ctx.fillRect(-6, -9, 15, 11);
        ctx.fillStyle = INK;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(-13, -9 + i * 9, 2.2, 0, TAU);
          ctx.fill();
        }
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-3, -4); ctx.lineTo(6, -4);
        ctx.moveTo(-3, 0); ctx.lineTo(3, 0);
        ctx.stroke();
        break;
      default: // shield
        ctx.beginPath();
        ctx.moveTo(0, -17);
        ctx.lineTo(15, -11);
        ctx.lineTo(15, 2);
        ctx.quadraticCurveTo(15, 13, 0, 19);
        ctx.quadraticCurveTo(-15, 13, -15, 2);
        ctx.lineTo(-15, -11);
        ctx.closePath();
        ctx.fillStyle = '#4aa3ff';
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -1, 6, 0, TAU);
        ctx.fillStyle = '#ffd93d';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.stroke();
        break;
    }
    ctx.restore();
  }
}
// backgrounds.js - five procedural arena backgrounds (classroom, playground, corridor, canteen, rooftop).
// Each is drawn ONCE into three cached canvases (far wall, mid props, ground) and then blitted every frame with
// a small parallax shift that follows the player; clouds drift live on the outdoor ones.
// Imports: CONFIG, utils. Exports: Background.
//
//   const bg = new Background('rooftop');   bg.draw(ctx, player.x, time);

import { CONFIG } from '../config.js';
import { mulberry32, roundRectPath } from '../utils.js';

const W = CONFIG.view.width;
const H = CONFIG.view.height;
const PAD = 80;                      // extra pixels on each side so parallax shift and screen shake never show a gap
const FULL_W = W + PAD * 2;
const FLOOR = CONFIG.arena.floorY;
const INK = CONFIG.theme.ink;
const FONT = CONFIG.theme.font;
const TAU = Math.PI * 2;
const GROUND_TOP = FLOOR - 40;
const GROUND_H = H + 40 - GROUND_TOP; // ground layer reaches y = 760

// ---------- drawing helpers ----------
function lin(c, y0, y1, a, b) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}

function box(c, x, y, w, h, fill, r = 0, lw = 4) {
  if (r) roundRectPath(c, x, y, w, h, r);
  else { c.beginPath(); c.rect(x, y, w, h); }
  c.fillStyle = fill;
  c.fill();
  if (lw) { c.lineWidth = lw; c.lineJoin = 'round'; c.strokeStyle = INK; c.stroke(); }
}

function circle(c, x, y, r, fill, lw = 0) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = fill;
  c.fill();
  if (lw) { c.lineWidth = lw; c.strokeStyle = INK; c.stroke(); }
}

function line(c, x0, y0, x1, y1, color, lw) {
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.lineWidth = lw;
  c.lineCap = 'round';
  c.strokeStyle = color;
  c.stroke();
}

function text(c, str, x, y, size, fill, align = 'center') {
  c.font = '900 ' + size + 'px ' + FONT;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = fill;
  c.fillText(str, x, y);
}

function makeLayer(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'));
  return cv;
}

const fullRect = (c, y, h, fill) => { c.fillStyle = fill; c.fillRect(-PAD, y, FULL_W, h); };

// ---------- the five backgrounds ----------
const BG = {
  // ===== classroom =====
  classroom: {
    far(c) {
      c.fillStyle = lin(c, 0, FLOOR, '#efe4c4', '#d9c9a0');
      c.fillRect(-PAD, 0, FULL_W, H);
      for (const wx of [70, 1010]) {
        box(c, wx - 8, 92, 216, 196, '#7a4a24', 0, 0);
        c.fillStyle = lin(c, 100, 280, '#8fd0ff', '#d8f0ff');
        c.fillRect(wx, 100, 200, 180);
        c.fillStyle = '#7a4a24';
        c.fillRect(wx + 96, 100, 8, 180);
        c.fillRect(wx, 186, 200, 8);
      }
      box(c, 380, 84, 520, 214, '#7a4a24', 10, 0);
      box(c, 392, 96, 496, 190, '#24493a', 6, 0);
      text(c, 'AI-A DIVISION', 640, 160, 38, 'rgba(255,255,255,0.85)');
      text(c, 'ROYALE', 640, 206, 38, 'rgba(255,255,255,0.85)');
      c.fillStyle = '#e8dcc0';
      c.fillRect(420, 292, 120, 6);
      circle(c, 640, 46, 26, '#fff', 4);
      line(c, 640, 46, 640, 30, INK, 3);
      line(c, 640, 46, 652, 52, INK, 3);
    },
    mid(c) {
      const rng = mulberry32(11);
      const pal = ['#e74c3c', '#3498db', '#f1c40f', '#2ecc71', '#9b59b6', '#e67e22', '#ecf0f1'];
      box(c, 24, 330, 170, 262, '#9a6a3a', 6);
      for (let r = 0; r < 4; r++) {
        const sy = 342 + r * 62;
        let x = 36;
        for (;;) {
          const bw = 9 + Math.floor(rng() * 8);
          const bh = 38 + Math.floor(rng() * 14);
          if (x + bw > 180) break;
          box(c, x, sy + 52 - bh, bw, bh, pal[Math.floor(rng() * pal.length)], 0, 2);
          x += bw + 1;
        }
        box(c, 30, sy + 52, 158, 8, '#7a4a24', 0, 3);
      }
      box(c, 1020, 500, 210, 92, '#8a5a2e', 4);
      box(c, 1008, 484, 234, 20, '#b07a3a', 4);
      circle(c, 1060, 474, 12, '#e63946', 3);
      box(c, 1110, 462, 56, 22, '#3498db', 3, 2);
      box(c, 1116, 446, 48, 16, '#f1c40f', 3, 2);
      box(c, 250, 350, 96, 124, '#fff6dc', 4);
      circle(c, 285, 400, 18, '#6bbf59', 2);
      circle(c, 315, 430, 14, '#6bbf59', 2);
      circle(c, 292, 445, 10, '#4aa3ff', 2);
    },
    ground(c) {
      fullRect(c, FLOOR - 22, 22, '#8a5a2e');
      c.fillStyle = lin(c, FLOOR, 760, '#c9a26a', '#9c7340');
      c.fillRect(-PAD, FLOOR, FULL_W, 160);
      c.strokeStyle = 'rgba(90,54,26,0.3)';
      c.lineWidth = 2;
      for (let x = -PAD - 40; x < W + PAD + 80; x += 90) {
        c.beginPath(); c.moveTo(x, FLOOR); c.lineTo(x - 40, 760); c.stroke();
      }
      fullRect(c, FLOOR, 3, 'rgba(255,255,255,0.25)');
    },
  },

  // ===== playground =====
  playground: {
    clouds: { color: 'rgba(255,255,255,0.92)', y: [50, 230], n: 5, speed: [6, 14] },
    far(c) {
      c.fillStyle = lin(c, 0, FLOOR, '#7fd0ff', '#e2f6ff');
      c.fillRect(-PAD, 0, FULL_W, H);
      const glow = c.createRadialGradient(1100, 110, 10, 1100, 110, 120);
      glow.addColorStop(0, 'rgba(255,240,150,0.9)');
      glow.addColorStop(1, 'rgba(255,240,150,0)');
      c.fillStyle = glow;
      c.fillRect(960, -30, 280, 280);
      circle(c, 1100, 110, 44, '#ffe56b', 4);
      c.fillStyle = '#8fd36a';
      c.beginPath(); c.ellipse(300, 600, 560, 130, 0, 0, TAU); c.fill();
      c.fillStyle = '#7bc65a';
      c.beginPath(); c.ellipse(1000, 610, 620, 140, 0, 0, TAU); c.fill();
      // school building
      box(c, 430, 310, 420, 26, '#a85a35', 0, 4);
      box(c, 440, 336, 400, 230, '#e0915c', 0, 4);
      for (let r = 0; r < 2; r++) {
        for (let i = 0; i < 6; i++) {
          if (r === 1 && (i === 2 || i === 3)) continue;
          box(c, 462 + i * 62, 360 + r * 92, 40, 50, '#bfe6ff', 3, 3);
        }
      }
      box(c, 580, 480, 120, 86, '#7a4a24', 4);
      line(c, 640, 480, 640, 566, INK, 3);
      line(c, 640, 310, 640, 230, '#666', 4);
      c.beginPath(); c.moveTo(642, 232); c.lineTo(690, 246); c.lineTo(642, 262); c.closePath();
      c.fillStyle = '#e63946'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
      for (const tx of [110, 1170]) {
        box(c, tx - 12, 440, 24, 150, '#7a4a24', 0, 4);
        circle(c, tx, 420, 64, '#3ea84d', 4);
        circle(c, tx - 40, 450, 44, '#47b856', 4);
        circle(c, tx + 40, 450, 44, '#47b856', 4);
      }
    },
    mid(c) {
      // chain-link fence
      c.save();
      c.beginPath(); c.rect(-PAD, 478, FULL_W, 104); c.clip();
      c.strokeStyle = 'rgba(120,120,140,0.5)';
      c.lineWidth = 2;
      for (let x = -PAD - 110; x < W + PAD + 110; x += 22) {
        c.beginPath(); c.moveTo(x, 478); c.lineTo(x + 104, 582); c.stroke();
        c.beginPath(); c.moveTo(x + 104, 478); c.lineTo(x, 582); c.stroke();
      }
      c.restore();
      fullRect(c, 470, 10, '#c9c9d4');
      fullRect(c, 578, 10, '#c9c9d4');
      c.strokeStyle = INK; c.lineWidth = 3;
      c.strokeRect(-PAD, 470, FULL_W, 10);
      c.strokeRect(-PAD, 578, FULL_W, 10);
      for (let x = -PAD; x < W + PAD; x += 120) box(c, x, 456, 12, 134, '#c9c9d4', 3, 3);
      // swing set
      line(c, 160, 590, 210, 366, '#555', 8); line(c, 340, 590, 290, 366, '#555', 8);
      box(c, 190, 358, 120, 12, '#e63946', 4);
      for (const sx of [225, 275]) { line(c, sx, 370, sx, 500, '#444', 3); box(c, sx - 16, 498, 32, 9, '#3498db', 3, 3); }
      // basketball hoop
      box(c, 1100, 360, 12, 230, '#888', 0, 3);
      box(c, 1052, 322, 78, 54, '#fff', 4);
      box(c, 1076, 344, 30, 22, 'rgba(0,0,0,0)', 0, 3);
      c.beginPath(); c.ellipse(1060, 388, 16, 5, 0, 0, TAU);
      c.lineWidth = 4; c.strokeStyle = '#ff7a1a'; c.stroke();
    },
    ground(c) {
      fullRect(c, FLOOR - 30, 30, '#6bbf59');
      fullRect(c, FLOOR - 30, 5, '#58a84a');
      c.fillStyle = lin(c, FLOOR, 760, '#74777f', '#50535b');
      c.fillRect(-PAD, FLOOR, FULL_W, 160);
      c.strokeStyle = 'rgba(255,255,255,0.55)';
      c.lineWidth = 5;
      c.beginPath(); c.moveTo(-PAD, FLOOR + 38); c.lineTo(W + PAD, FLOOR + 38); c.stroke();
      c.beginPath(); c.ellipse(640, 700, 170, 34, 0, 0, TAU); c.stroke();
      c.strokeStyle = 'rgba(255,217,61,0.5)';
      c.beginPath(); c.moveTo(640, FLOOR + 38); c.lineTo(640, 740); c.stroke();
      fullRect(c, FLOOR, 3, 'rgba(255,255,255,0.25)');
    },
  },

  // ===== corridor =====
  corridor: {
    far(c) {
      c.fillStyle = '#f0e8cf'; c.fillRect(-PAD, 0, FULL_W, 360);
      c.fillStyle = '#4e9aa3'; c.fillRect(-PAD, 360, FULL_W, H - 360);
      fullRect(c, 0, 64, '#cfd3d8');
      c.strokeStyle = INK; c.lineWidth = 3;
      c.strokeRect(-PAD, 0, FULL_W, 64);
      for (let x = 20; x < W + PAD; x += 250) {
        box(c, x, 22, 150, 18, '#fffbe0', 4, 3);
        c.fillStyle = 'rgba(255,250,200,0.12)';
        c.beginPath(); c.moveTo(x, 40); c.lineTo(x + 150, 40); c.lineTo(x + 230, 360); c.lineTo(x - 80, 360); c.closePath(); c.fill();
      }
      let i = 0;
      for (let x = -PAD; x < W + PAD; x += 76, i++) {
        box(c, x, 140, 70, 440, i % 2 ? '#3470ad' : '#3b82c4', 0, 4);
        for (let j = 0; j < 3; j++) { c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x + 14, 160 + j * 11, 42, 4); }
        box(c, x + 22, 300, 26, 14, '#e8eef2', 2, 2);
        line(c, x + 52, 350, x + 52, 392, '#c9d3da', 5);
      }
    },
    mid(c) {
      for (const dx of [290, 890]) {
        box(c, dx - 10, 166, 120, 426, '#6b4a2b', 0, 4);
        box(c, dx, 176, 100, 416, '#a9713a', 0, 3);
        box(c, dx + 20, 198, 60, 82, '#bfe6ff', 3, 3);
        box(c, dx + 12, 132, 76, 26, '#22a45d', 4, 3);
        text(c, dx === 290 ? 'EXIT' : '8-A', dx + 50, 146, 18, '#fff');
        circle(c, dx + 86, 400, 6, '#e8c04a', 2);
      }
      box(c, 540, 250, 200, 150, '#b07a3a', 6);
      box(c, 550, 260, 180, 130, '#d9b98a', 3, 2);
      const notes = [['#ff8a8a', 566, 276], ['#8ad1ff', 626, 272], ['#ffe56b', 676, 280], ['#9be29b', 586, 328], ['#ffb347', 650, 334]];
      for (const [col, nx, ny] of notes) box(c, nx, ny, 42, 40, col, 0, 2);
      box(c, 1130, 500, 54, 90, '#7d8a94', 8);
      box(c, 1124, 494, 66, 14, '#9aa7b0', 5, 3);
    },
    ground(c) {
      fullRect(c, FLOOR - 22, 22, '#2f5560');
      for (let r = 0; r < 4; r++) {
        for (let x = -PAD - 64; x < W + PAD + 64; x += 64) {
          const idx = Math.round((x + PAD) / 64) + r;
          c.fillStyle = idx % 2 ? '#d9d2c0' : '#bfb7a2';
          c.fillRect(x, FLOOR + r * 36, 64, 36);
        }
      }
      c.strokeStyle = 'rgba(60,50,30,0.25)'; c.lineWidth = 2;
      for (let r = 0; r <= 4; r++) { c.beginPath(); c.moveTo(-PAD, FLOOR + r * 36); c.lineTo(W + PAD, FLOOR + r * 36); c.stroke(); }
      fullRect(c, FLOOR, 3, 'rgba(255,255,255,0.3)');
    },
  },

  // ===== canteen =====
  canteen: {
    far(c) {
      c.fillStyle = lin(c, 0, FLOOR, '#f6dfae', '#e9c785');
      c.fillRect(-PAD, 0, FULL_W, H);
      fullRect(c, 380, H - 380, '#d9774f');
      c.strokeStyle = INK; c.lineWidth = 3;
      c.beginPath(); c.moveTo(-PAD, 380); c.lineTo(W + PAD, 380); c.stroke();
      box(c, 420, 90, 440, 160, '#7a4a24', 8);
      box(c, 432, 102, 416, 136, '#2a2f2a', 4, 0);
      text(c, "TODAY'S MENU", 640, 136, 32, '#fff6c8');
      text(c, 'Samosa  \u00B7  Chai  \u00B7  Pizza', 640, 184, 26, 'rgba(255,255,255,0.85)');
      text(c, 'Lunch break!', 640, 218, 18, 'rgba(255,217,61,0.9)');
      for (const lx of [190, 640, 1090]) {
        line(c, lx, 0, lx, 70, INK, 3);
        const glow = c.createRadialGradient(lx, 110, 6, lx, 110, 110);
        glow.addColorStop(0, 'rgba(255,230,140,0.45)');
        glow.addColorStop(1, 'rgba(255,230,140,0)');
        c.fillStyle = glow; c.fillRect(lx - 120, 0, 240, 240);
        c.beginPath(); c.moveTo(lx - 16, 70); c.lineTo(lx + 16, 70); c.lineTo(lx + 36, 112); c.lineTo(lx - 36, 112); c.closePath();
        c.fillStyle = '#e8503a'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
      }
      box(c, 60, 140, 120, 170, '#fffdf2', 4);
      circle(c, 100, 190, 18, '#e63946', 3);
      circle(c, 142, 200, 16, '#4cd964', 3);
      circle(c, 118, 246, 17, '#ffb347', 3);
      text(c, 'EAT WELL', 120, 288, 18, INK);
    },
    mid(c) {
      c.fillStyle = 'rgba(190,230,255,0.28)';
      c.fillRect(-PAD, 330, FULL_W, 76);
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 3;
      c.strokeRect(-PAD, 330, FULL_W, 76);
      box(c, -PAD, 420, FULL_W, 172, '#b8433a', 0, 4);
      for (let x = -PAD + 30; x < W + PAD; x += 140) box(c, x, 446, 110, 110, '#a23a33', 6, 3);
      box(c, -PAD, 402, FULL_W, 22, '#d7dde2', 0, 4);
      for (let x = 60; x < W; x += 230) {
        box(c, x, 394, 70, 8, '#8a8f9a', 0, 3);
        c.beginPath(); c.moveTo(x + 90, 402); c.lineTo(x + 130, 402); c.lineTo(x + 110, 366); c.closePath();
        c.fillStyle = '#e0a040'; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
        circle(c, x + 160, 388, 13, '#e63946', 3);
      }
      box(c, 1030, 360, 80, 44, '#3b4048', 6);
      box(c, 1042, 370, 40, 14, '#9be29b', 2, 2);
    },
    ground(c) {
      fullRect(c, FLOOR - 22, 22, '#7a3b2c');
      for (let r = 0; r < 4; r++) {
        for (let x = -PAD - 60; x < W + PAD + 60; x += 60) {
          const idx = Math.round((x + PAD) / 60) + r;
          c.fillStyle = idx % 2 ? '#f4e1b8' : '#e3b970';
          c.fillRect(x, FLOOR + r * 36, 60, 36);
        }
      }
      c.strokeStyle = 'rgba(90,54,26,0.2)'; c.lineWidth = 2;
      for (let r = 0; r <= 4; r++) { c.beginPath(); c.moveTo(-PAD, FLOOR + r * 36); c.lineTo(W + PAD, FLOOR + r * 36); c.stroke(); }
      fullRect(c, FLOOR, 3, 'rgba(255,255,255,0.3)');
    },
  },

  // ===== rooftop =====
  rooftop: {
    clouds: { color: 'rgba(90,64,140,0.55)', y: [80, 300], n: 5, speed: [4, 9] },
    far(c) {
      const rng = mulberry32(5);
      c.fillStyle = lin(c, 0, FLOOR, '#2b1f5c', '#ff9a62');
      c.fillRect(-PAD, 0, FULL_W, H);
      for (let i = 0; i < 70; i++) {
        c.fillStyle = 'rgba(255,255,255,' + (0.35 + rng() * 0.6) + ')';
        const s = rng() < 0.2 ? 3 : 2;
        c.fillRect(-PAD + rng() * FULL_W, rng() * 320, s, s);
      }
      circle(c, 190, 120, 40, '#fff3c4', 4);
      circle(c, 176, 108, 8, 'rgba(210,190,130,0.7)');
      circle(c, 204, 134, 6, 'rgba(210,190,130,0.7)');
      let x = -PAD;
      while (x < W + PAD) {
        const bw = 60 + Math.floor(rng() * 50);
        const bh = 90 + Math.floor(rng() * 110);
        c.fillStyle = '#4d3a7d';
        c.fillRect(x, 500 - bh, bw, bh + 140);
        x += bw - 6;
      }
      x = -PAD;
      while (x < W + PAD) {
        const bw = 70 + Math.floor(rng() * 60);
        const bh = 60 + Math.floor(rng() * 120);
        const top = 540 - bh;
        c.fillStyle = '#2b2350';
        c.fillRect(x, top, bw, bh + 100);
        c.fillStyle = '#ffd86b';
        for (let wy = top + 12; wy < 520; wy += 22) {
          for (let wx = x + 10; wx < x + bw - 12; wx += 18) if (rng() < 0.35) c.fillRect(wx, wy, 8, 10);
        }
        x += bw + 4;
      }
    },
    mid(c) {
      // water tank
      for (const lx of [74, 108, 144, 176]) box(c, lx, 440, 8, 150, '#5b616e', 0, 3);
      box(c, 60, 330, 130, 120, '#8a8f9c', 16);
      for (const by of [362, 398]) line(c, 60, by, 190, by, INK, 3);
      // stairwell shack
      box(c, 780, 420, 160, 172, '#9aa0ad', 0, 4);
      box(c, 770, 408, 180, 18, '#6f7582', 0, 4);
      box(c, 826, 484, 66, 108, '#5b4a3a', 3, 4);
      // AC unit
      box(c, 1010, 500, 130, 90, '#b9bfca', 6);
      circle(c, 1048, 545, 26, '#8e95a2', 3);
      circle(c, 1048, 545, 8, '#5b616e', 2);
      // antenna
      line(c, 1210, 590, 1210, 290, '#444', 7);
      line(c, 1170, 340, 1250, 340, '#444', 5);
      line(c, 1180, 390, 1240, 390, '#444', 5);
      circle(c, 1210, 284, 8, '#ff4d4d', 2);
      // railing
      fullRect(c, 480, 9, '#3c3a46');
      fullRect(c, 536, 7, '#3c3a46');
      c.strokeStyle = INK; c.lineWidth = 3;
      c.strokeRect(-PAD, 480, FULL_W, 9);
      for (let x = -PAD; x < W + PAD; x += 80) box(c, x, 470, 10, 122, '#3c3a46', 0, 3);
    },
    ground(c) {
      c.fillStyle = lin(c, FLOOR, 760, '#8a8794', '#66636f');
      c.fillRect(-PAD, FLOOR, FULL_W, 160);
      for (let x = -PAD - 40; x < W + PAD + 80; x += 80) {
        c.strokeStyle = 'rgba(30,26,50,0.25)'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(x, FLOOR); c.lineTo(x - 36, 760); c.stroke();
      }
      c.fillStyle = 'rgba(160,190,230,0.18)';
      c.beginPath(); c.ellipse(420, 690, 120, 14, 0, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(940, 720, 90, 10, 0, 0, TAU); c.fill();
      fullRect(c, FLOOR - 26, 26, '#2a2832');
      c.save();
      c.beginPath(); c.rect(-PAD, FLOOR - 26, FULL_W, 26); c.clip();
      c.fillStyle = '#ffd93d';
      for (let x = -PAD - 30; x < W + PAD + 30; x += 36) {
        c.beginPath(); c.moveTo(x, FLOOR); c.lineTo(x + 18, FLOOR); c.lineTo(x + 36, FLOOR - 26); c.lineTo(x + 18, FLOOR - 26); c.closePath(); c.fill();
      }
      c.restore();
      c.strokeStyle = INK; c.lineWidth = 3;
      c.strokeRect(-PAD, FLOOR - 26, FULL_W, 26);
      fullRect(c, FLOOR, 3, 'rgba(255,255,255,0.2)');
    },
  },
};

export class Background {
  constructor(name) {
    this.name = BG[name] ? name : 'classroom';
    const def = BG[this.name];
    this.far = makeLayer(FULL_W, H, (c) => { c.translate(PAD, 0); def.far(c); });
    this.mid = makeLayer(FULL_W, H, (c) => { c.translate(PAD, 0); def.mid(c); });
    this.ground = makeLayer(FULL_W, GROUND_H, (c) => { c.translate(PAD, -GROUND_TOP); def.ground(c); });

    this.clouds = null;
    if (def.clouds) {
      const cd = def.clouds;
      const rng = mulberry32(21);
      this.cloudColor = cd.color;
      this.clouds = [];
      for (let i = 0; i < cd.n; i++) {
        this.clouds.push({
          x0: rng() * (W + 500), y: cd.y[0] + rng() * (cd.y[1] - cd.y[0]),
          s: 0.7 + rng() * 0.8, v: cd.speed[0] + rng() * (cd.speed[1] - cd.speed[0]),
        });
      }
    }
  }

  // px = player x (drives the parallax shift), t = time in seconds (drives the clouds)
  draw(ctx, px, t) {
    const sx = px - W / 2;
    ctx.drawImage(this.far, -PAD - sx * 0.03, 0);
    if (this.clouds) {
      ctx.fillStyle = this.cloudColor;
      for (const cl of this.clouds) {
        const x = ((cl.x0 + t * cl.v) % (W + 500)) - 250 - sx * 0.04;
        const s = cl.s;
        for (const [ox, oy, rx, ry] of [[0, 0, 50, 22], [36, 6, 40, 18], [-34, 8, 36, 16], [4, -14, 34, 20]]) {
          ctx.beginPath();
          ctx.ellipse(x + ox * s, cl.y + oy * s, rx * s, ry * s, 0, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.drawImage(this.mid, -PAD - sx * 0.07, 0);
    ctx.drawImage(this.ground, -PAD, GROUND_TOP);
  }
}
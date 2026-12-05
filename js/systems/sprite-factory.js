// sprite-factory.js - builds a real sprite sheet for each fighter (all 10 animations, 36 frames) from
// skeleton poses: thick comic outline, class outfit, face photo in the head, skin-toned hands.
// Also builds the GORILLA form sheet (fur, long arms, hunched back, same face) for fighters with a transform.
// Sheets are built lazily on first use and cached in one shared cache. Sprites face RIGHT (draw-character flips them).
// Imports: CONFIG, utils. Exports: SpriteFactory, getSheet, LAYOUT.

import { CONFIG } from '../config.js';
import { roundRectPath } from '../utils.js';

const SP = CONFIG.sprite;
const D2R = Math.PI / 180;
const TAU = Math.PI * 2;
const INK = CONFIG.theme.ink;

// ---------- sheet layout: frames are packed in reading order ----------
export const LAYOUT = (() => {
  const anims = {};
  let idx = 0;
  for (const [name, def] of Object.entries(SP.animations)) {
    anims[name] = { start: idx, count: def.frames, fps: def.fps, loop: def.loop };
    idx += def.frames;
  }
  return { anims, total: idx, cols: SP.cols, rows: Math.ceil(idx / SP.cols) };
})();

// ---------- poses ----------
// Angles are in degrees. 0 = pointing straight down, positive = towards the facing direction.
// arm/leg = [upper angle, lower angle RELATIVE to the upper]. lean = torso tilt (+ = forward).
// ox/oy/rot/sc transform the whole body around the feet (used for the KO fall).
const BASE = {
  ox: 0, oy: 0, rot: 0, sc: 1, lean: 4, head: [0, 0, 0],
  armF: [30, 70], armB: [10, 85], legF: [14, -14], legB: [-16, 14],
  hurt: false, xEyes: false, block: false,
};
const P = (o) => Object.assign({}, BASE, o);

const POSES = {
  idle: [
    P({}),
    P({ lean: 6, head: [0, 1.5, 0], legF: [16, -26], legB: [-18, 22], armF: [32, 74], armB: [12, 88] }),
    P({ lean: 7, head: [0, 2.5, 0], legF: [17, -32], legB: [-19, 28], armF: [34, 76], armB: [14, 90] }),
    P({ lean: 5, head: [0, 1, 0], legF: [15, -22], legB: [-17, 18], armF: [32, 72], armB: [12, 86] }),
  ],
  walk: Array.from({ length: 6 }, (_, i) => {
    const t = (i / 6) * Math.PI * 2;
    const leg = (ph) => [34 * Math.sin(ph), -(10 + 32 * Math.max(0, Math.cos(ph)))];
    return P({
      lean: 9,
      head: [0, -2 * Math.abs(Math.sin(t)), 0],
      legF: leg(t), legB: leg(t + Math.PI),
      armF: [30 - 16 * Math.sin(t), 70], armB: [10 + 16 * Math.sin(t), 85],
    });
  }),
  jump: [
    P({ lean: 6, legF: [40, -70], legB: [-12, -30], armF: [105, 30], armB: [70, 40] }),
    P({ lean: 2, legF: [24, -34], legB: [-26, -8], armF: [140, 20], armB: [120, 25] }),
  ],
  punch: [
    P({ lean: 10, armF: [20, 125], armB: [8, 95], legF: [26, -22], legB: [-24, 12] }),
    P({ lean: 16, ox: -4, armF: [88, 4], armB: [6, 95], legF: [30, -26], legB: [-26, 14] }),
    P({ lean: 18, ox: -6, armF: [92, 2], armB: [6, 95], legF: [32, -30], legB: [-28, 16] }),
    P({ lean: 8, ox: -2, armF: [50, 62], armB: [10, 90], legF: [22, -20], legB: [-20, 12] }),
  ],
  kick: [
    P({ lean: -4, ox: -2, legF: [62, -105], legB: [-6, 6], armF: [20, 95], armB: [-10, 100] }),
    P({ lean: -14, ox: -10, legF: [90, -2], legB: [-4, 4], armF: [10, 100], armB: [-20, 90] }),
    P({ lean: -16, ox: -10, legF: [92, 0], legB: [-4, 4], armF: [8, 100], armB: [-22, 90] }),
    P({ lean: -2, ox: -4, legF: [45, -70], legB: [-6, 6], armF: [24, 90], armB: [-6, 95] }),
  ],
  throw: [
    P({ lean: -6, armF: [-60, 30], armB: [20, 80], legF: [20, -24], legB: [-22, 16] }),
    P({ lean: 12, armF: [120, -10], armB: [10, 85], legF: [26, -26], legB: [-24, 16] }),
    P({ lean: 16, ox: -3, armF: [95, 5], armB: [8, 85], legF: [30, -28], legB: [-26, 16] }),
    P({ lean: 8, armF: [45, 50], armB: [10, 85], legF: [20, -20], legB: [-20, 14] }),
  ],
  block: [
    P({ lean: 14, head: [3, 3, 0], armF: [75, 100], armB: [60, 110], legF: [22, -40], legB: [-18, 30], block: true }),
  ],
  hurt: [
    P({ lean: -14, head: [-6, 1, -8], armF: [-10, 20], armB: [-30, 30], legF: [8, -8], legB: [-26, 20], hurt: true }),
    P({ lean: -8, head: [-3, 2, -4], armF: [0, 30], armB: [-20, 40], legF: [10, -12], legB: [-22, 18], hurt: true }),
  ],
  special: [
    P({ lean: 22, legF: [40, -60], legB: [-30, 30], armF: [-35, -15], armB: [-45, -10] }),
    P({ lean: 28, head: [0, 3, 0], legF: [50, -80], legB: [-34, 40], armF: [-50, -20], armB: [-55, -15] }),
    P({ lean: 2, legF: [30, -70], legB: [-20, -40], armF: [170, 5], armB: [165, 10] }),
    P({ lean: 24, legF: [28, -34], legB: [-26, -10], armF: [70, 12], armB: [60, 14] }),
    P({ lean: 32, ox: -4, head: [4, 4, 0], legF: [48, -90], legB: [-36, 46], armF: [38, 8], armB: [30, 10] }),
  ],
  ko: [
    P({ lean: -20, ox: 6, rot: -0.25, head: [-6, 0, -10], armF: [-20, 30], armB: [-40, 30], legF: [10, -10], legB: [-28, 20], hurt: true }),
    P({ lean: -10, ox: 18, oy: -6, rot: -0.7, sc: 0.9, head: [-4, 0, -6], armF: [-60, 30], armB: [-80, 20], legF: [30, -30], legB: [-20, 10], hurt: true }),
    P({ lean: 0, ox: 44, oy: -14, rot: -1.3, sc: 0.74, armF: [40, 20], armB: [-20, 20], legF: [14, -6], legB: [-10, 6], xEyes: true }),
    P({ lean: 0, ox: 52, oy: -14, rot: -1.5, sc: 0.72, armF: [20, 10], armB: [-10, 10], legF: [10, -5], legB: [-8, 5], xEyes: true }),
  ],
};

// ---------- colour helper ----------
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const target = amt < 0 ? 0 : 255;
  const p = Math.abs(amt);
  r = Math.round((target - r) * p + r);
  g = Math.round((target - g) * p + g);
  b = Math.round((target - b) * p + b);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

// ---------- the figure ----------
// ch.form === 'gorilla' draws the gorilla body instead of the class outfit (same face on the head).
function drawFigure(ctx, ch, pose, cell) {
  const G = ch.form === 'gorilla';
  const GS = SP.gorilla;
  const b = G ? GS.build : (SP.build[ch.className] || SP.build.bruiser);
  const [L1, L2] = G ? GS.legs : SP.dims.legs;
  const [A1, A2] = G ? GS.arms : SP.dims.arms;
  const NECK = G ? GS.neck : SP.dims.neck;
  const HR = SP.dims.headRadius;
  const OL = SP.outline;
  const shirt = G ? GS.fur : ch.color;
  const skin = G ? GS.hand : ch.skin;          // hands (and arms for people)
  const foreArm = G ? GS.fur : ch.skin;        // lower arm colour
  const pants = G ? GS.fur : SP.pantsColor;
  const shoe = G ? GS.foot : SP.shoeColor;
  const r = (d) => d * D2R;

  // --- solve the skeleton (relative to the hip) ---
  const solveLeg = (a) => {
    const h = r(a[0]), t = r(a[0] + a[1]);
    const kx = Math.sin(h) * L1, ky = Math.cos(h) * L1;
    return { k: { x: kx, y: ky }, f: { x: kx + Math.sin(t) * L2, y: ky + Math.cos(t) * L2 } };
  };
  const lf = solveLeg(pose.legF);
  const lb = solveLeg(pose.legB);
  const lowest = Math.max(lf.f.y, lb.f.y);
  const hip = { x: 0, y: -(lowest + SP.shoeHeight) }; // grounds the lowest foot automatically
  const lean = r(pose.lean + (G ? GS.hunch : 0));
  const sh = { x: hip.x + Math.sin(lean) * b.torsoH, y: hip.y - Math.cos(lean) * b.torsoH };
  const head = {
    x: sh.x + Math.sin(lean) * NECK + pose.head[0],
    y: sh.y - Math.cos(lean) * NECK + pose.head[1],
  };
  const solveArm = (a) => {
    const s = r(a[0]), t = r(a[0] + a[1]);
    const e = { x: sh.x + Math.sin(s) * A1, y: sh.y + Math.cos(s) * A1 };
    const w = { x: e.x + Math.sin(t) * A2, y: e.y + Math.cos(t) * A2 };
    return { s: { x: sh.x, y: sh.y }, e, w };
  };
  const af = solveArm(pose.armF);
  const ab = solveArm(pose.armB);

  // --- drawing helpers ---
  const path3 = (a, c, d, width, col) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.strokeStyle = col;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const seg = (a, c, width, col) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
    ctx.strokeStyle = col;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const drawArm = (arm) => {
    path3(arm.s, arm.e, arm.w, b.limb + OL * 2, INK);
    seg(arm.s, arm.e, b.limb, shirt);
    seg(arm.e, arm.w, b.limb - 1, foreArm);
    ctx.beginPath();
    ctx.arc(arm.w.x, arm.w.y, b.limb * 0.62 + 1, 0, TAU);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.lineWidth = OL - 1;
    ctx.strokeStyle = INK;
    ctx.stroke();
  };
  const drawLeg = (leg) => {
    const k = { x: hip.x + leg.k.x, y: hip.y + leg.k.y };
    const f = { x: hip.x + leg.f.x, y: hip.y + leg.f.y };
    path3(hip, k, f, b.leg + OL * 2, INK);
    seg(hip, k, b.leg, pants);
    seg(k, f, b.leg - 1, pants);
    roundRectPath(ctx, f.x - 6, f.y - 2, G ? 26 : 20, SP.shoeHeight + 3, 4);
    ctx.fillStyle = shoe;
    ctx.fill();
    ctx.lineWidth = OL - 1;
    ctx.strokeStyle = INK;
    ctx.stroke();
  };
  const inTorso = (fn) => {
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    fn();
    ctx.restore();
  };
  const fillOutline = (fill) => {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = OL;
    ctx.strokeStyle = INK;
    ctx.stroke();
  };

  ctx.save();
  ctx.translate(cell.cx + pose.ox, cell.gy + pose.oy);
  ctx.rotate(pose.rot);
  ctx.scale(pose.sc, pose.sc);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. backpack (thrower), behind everything
  if (ch.className === 'thrower' && !G) {
    inTorso(() => {
      roundRectPath(ctx, -b.torsoW / 2 - 11, -b.torsoH + 4, 18, 34, 7);
      fillOutline('#7a4a24');
      ctx.fillStyle = '#5a361a';
      ctx.fillRect(-b.torsoW / 2 - 9, -b.torsoH + 18, 14, 4);
    });
  }

  // 2. back arm, 3. back leg
  drawArm(ab);
  drawLeg(lb);

  // 4. torso: trousers hip piece + shirt + class details
  inTorso(() => {
    roundRectPath(ctx, -b.torsoW / 2 + 1, -10, b.torsoW - 2, 22, 8);
    fillOutline(pants);

    roundRectPath(ctx, -b.torsoW / 2, -b.torsoH - 2, b.torsoW, b.torsoH - 6, 13);
    fillOutline(shirt);

    const cy = -b.torsoH * 0.5;
    if (G) {
      ctx.beginPath();
      ctx.ellipse(4, cy + 2, b.torsoW * 0.3, b.torsoH * 0.3, 0, 0, TAU);
      ctx.fillStyle = GS.chest;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.strokeStyle = shade(GS.fur, -0.45); // fur tufts
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const fx = -b.torsoW / 2 + 7 + i * 6;
        ctx.beginPath();
        ctx.moveTo(fx, -b.torsoH + 4);
        ctx.lineTo(fx - 3, -b.torsoH + 13);
        ctx.stroke();
      }
    } else if (ch.className === 'bruiser') {
      ctx.fillStyle = shade(shirt, -0.3);
      ctx.fillRect(-b.torsoW / 2 + 3, cy - 3, b.torsoW - 6, 7);
    } else if (ch.className === 'speedster') {
      ctx.beginPath();
      ctx.moveTo(3, cy - 13); ctx.lineTo(-7, cy + 2); ctx.lineTo(-1, cy + 2);
      ctx.lineTo(-4, cy + 15); ctx.lineTo(7, cy - 3); ctx.lineTo(1, cy - 3);
      ctx.closePath();
      ctx.fillStyle = '#ffe14a';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
    } else if (ch.className === 'thrower') {
      ctx.strokeStyle = '#7a4a24';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-b.torsoW / 2 + 4, -b.torsoH + 2);
      ctx.lineTo(-b.torsoW / 2 + 5, -12);
      ctx.stroke();
    } else if (ch.className === 'prefect') {
      ctx.strokeStyle = shade(shirt, -0.5);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-6, -b.torsoH + 1); ctx.lineTo(2, cy + 4); ctx.lineTo(10, -b.torsoH + 1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(1, -b.torsoH * 0.78); ctx.lineTo(7, -b.torsoH * 0.78);
      ctx.lineTo(8, cy + 8); ctx.lineTo(4, cy + 13); ctx.lineTo(0, cy + 8);
      ctx.closePath();
      ctx.fillStyle = '#e63946';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-9, cy - 2, 4.5, 0, TAU);
      ctx.fillStyle = '#ffd93d';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  });

  // 5. front leg
  drawLeg(lf);

  // 6. neck + head
  const neckW = G ? 26 : 14;
  seg(sh, head, neckW + OL * 2, INK);
  seg(sh, head, neckW, G ? GS.fur : skin);

  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(pose.head[2] * D2R);

  if (ch.className === 'speedster' && !G) { // headband tails behind the head
    ctx.fillStyle = '#e63946';
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    for (const dy of [0, 7]) {
      ctx.beginPath();
      ctx.moveTo(-HR + 3, -HR * 0.55 + dy);
      ctx.lineTo(-HR - 16, -HR * 0.55 + dy - 6 + dy);
      ctx.lineTo(-HR - 12, -HR * 0.55 + dy + 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  if (G) { // gorilla ears and a ring of fur around the face
    for (const ex of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(ex * (HR + 2), 2, 9, 0, TAU);
      ctx.fillStyle = GS.hand;
      ctx.fill();
      ctx.lineWidth = OL - 1;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, -3, HR + 7, 0, TAU);
    ctx.fillStyle = GS.fur;
    ctx.fill();
    ctx.lineWidth = OL;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(0, 0, HR, 0, TAU);
  ctx.fillStyle = skin;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.drawImage(ch.face, -HR, -HR, HR * 2, HR * 2);
  if (G) { // heavy fur brow over the forehead
    ctx.fillStyle = GS.fur;
    ctx.beginPath();
    ctx.ellipse(0, -HR * 1.02, HR * 1.05, HR * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(-HR, -HR * 0.6, HR * 2, 4);
  }
  if (ch.className === 'speedster' && !G) {
    ctx.fillStyle = '#e63946';
    ctx.fillRect(-HR, -HR * 0.62, HR * 2, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(-HR, -HR * 0.62 + 3, HR * 2, 2);
  }
  if (pose.hurt) {
    ctx.fillStyle = 'rgba(255,40,40,0.28)';
    ctx.fillRect(-HR, -HR, HR * 2, HR * 2);
  }
  if (pose.xEyes) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    for (const ex of [-11, 11]) {
      ctx.beginPath();
      ctx.moveTo(ex - 5, -8); ctx.lineTo(ex + 5, 2);
      ctx.moveTo(ex + 5, -8); ctx.lineTo(ex - 5, 2);
      ctx.stroke();
    }
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(0, 0, HR, 0, TAU);
  ctx.lineWidth = OL + 1;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();

  // 7. front arm (+ prefect shield while blocking)
  drawArm(af);
  if (ch.className === 'prefect' && pose.block && !G) {
    const sx = af.w.x + 10, sy = af.w.y - 4;
    ctx.beginPath();
    ctx.moveTo(sx - 15, sy - 22);
    ctx.lineTo(sx + 15, sy - 22);
    ctx.lineTo(sx + 15, sy + 6);
    ctx.quadraticCurveTo(sx + 15, sy + 22, sx, sy + 28);
    ctx.quadraticCurveTo(sx - 15, sy + 22, sx - 15, sy + 6);
    ctx.closePath();
    fillOutline('#4aa3ff');
    ctx.beginPath();
    ctx.arc(sx, sy - 2, 7, 0, TAU);
    ctx.fillStyle = '#ffd93d';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  ctx.restore();
}

// ---------- sheet builder ----------
function buildSheet(ch, form) {
  const G = form === 'gorilla';
  const k = SP.sheetScale;
  const fw = G ? SP.gorilla.frameW : SP.frameW;
  const fh = G ? SP.gorilla.frameH : SP.frameH;
  const fig = form ? Object.assign({}, ch, { form }) : ch;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(LAYOUT.cols * fw * k);
  cv.height = Math.ceil(LAYOUT.rows * fh * k);
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingQuality = 'high';

  for (const [name, a] of Object.entries(LAYOUT.anims)) {
    const poses = POSES[name];
    for (let i = 0; i < a.count; i++) {
      const idx = a.start + i;
      const col = idx % LAYOUT.cols;
      const row = Math.floor(idx / LAYOUT.cols);
      ctx.save();
      ctx.scale(k, k);
      ctx.translate(col * fw, row * fh);
      ctx.beginPath();
      ctx.rect(0, 0, fw, fh);
      ctx.clip();
      drawFigure(ctx, fig, poses[Math.min(i, poses.length - 1)], { cx: fw / 2, gy: fh - SP.groundPad });
      ctx.restore();
    }
  }

  return { canvas: cv, anims: LAYOUT.anims, fw, fh, cols: LAYOUT.cols, scale: k, charId: ch.id };
}

// One shared cache for every sheet: key = fighter id, plus ":gorilla" for the transformed body.
const CACHE = new Map();

// form: undefined / null = the normal body, 'gorilla' = the gorilla body
export function getSheet(character, form) {
  const key = character.id + (form ? ':' + form : '');
  let sheet = CACHE.get(key);
  if (!sheet) {
    sheet = buildSheet(character, form || null);
    CACHE.set(key, sheet);
  }
  return sheet;
}

export class SpriteFactory {
  // Returns the (cached) sprite sheet for a fighter from the roster.
  get(character, form) { return getSheet(character, form); }
  has(character, form) { return CACHE.has(character.id + (form ? ':' + form : '')); }
  clear() { CACHE.clear(); }
}
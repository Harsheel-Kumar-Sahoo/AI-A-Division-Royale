// draw-character.js - draws one sprite frame (flipped for facing), with ground shadow, optional
// hit-flash tint and the floating name tag. Characters are blitted from the sheet, nothing is re-drawn.
// Imports: CONFIG, utils. Exports: drawCharacter, drawNameTag.

import { CONFIG } from '../config.js';
import { roundRectPath } from '../utils.js';

const SP = CONFIG.sprite;
let scratch = null; // reused canvas for the flash tint

// x,y = feet position (bottom centre). opts:
//   facing (1 right / -1 left), scale, alpha, flash (css colour, e.g. 'rgba(255,255,255,0.8)'),
//   groundY (shadow stays here while airborne), shadow (false to hide),
//   name, color (tag chip colour), tag (false to hide the name tag), tagSize
export function drawCharacter(ctx, sheet, animator, x, y, opts = {}) {
  const facing = opts.facing < 0 ? -1 : 1;
  const sc = opts.scale || 1;
  const alpha = opts.alpha === undefined ? 1 : opts.alpha;

  const anim = sheet.anims[animator.name] || sheet.anims.idle;
  const idx = anim.start + Math.min(animator.frame, anim.count - 1);
  const fw = sheet.fw, fh = sheet.fh, k = sheet.scale;
  const sx = (idx % sheet.cols) * fw * k;
  const sy = Math.floor(idx / sheet.cols) * fh * k;
  const sw = fw * k, sh = fh * k;

  // shadow
  if (opts.shadow !== false) {
    const gy = opts.groundY === undefined ? y : opts.groundY;
    const air = Math.max(0, gy - y);
    const shrink = 1 - Math.min(0.5, air / 400);
    ctx.save();
    ctx.globalAlpha = 0.28 * alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(x, gy + 2, 34 * sc * shrink, 8 * sc * shrink, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  let src = sheet.canvas, ssx = sx, ssy = sy;
  if (opts.flash) {
    if (!scratch) scratch = document.createElement('canvas');
    if (scratch.width !== sw || scratch.height !== sh) { scratch.width = sw; scratch.height = sh; }
    const sc2 = scratch.getContext('2d');
    sc2.globalCompositeOperation = 'source-over';
    sc2.clearRect(0, 0, sw, sh);
    sc2.drawImage(sheet.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    sc2.globalCompositeOperation = 'source-atop';
    sc2.fillStyle = opts.flash;
    sc2.fillRect(0, 0, sw, sh);
    sc2.globalCompositeOperation = 'source-over';
    src = scratch; ssx = 0; ssy = 0;
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * sc, sc);
  ctx.globalAlpha = alpha;
  ctx.drawImage(src, ssx, ssy, sw, sh, -fw / 2, -(fh - SP.groundPad), fw, fh);
  ctx.restore();

  if (opts.name && opts.tag !== false) {
    drawNameTag(ctx, opts.name, x, y - SP.tagOffset * sc - 12, opts.color, opts.tagSize || 16, alpha);
  }
}

export function drawNameTag(ctx, name, x, y, color, size = 16, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = '900 ' + size + 'px ' + CONFIG.theme.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chip = color ? size * 0.7 : 0;
  const w = ctx.measureText(name).width + 20 + chip;
  const h = size + 10;
  roundRectPath(ctx, x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fillStyle = 'rgba(20,16,10,0.8)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.stroke();
  let tx = x;
  if (color) {
    ctx.beginPath();
    ctx.arc(x - w / 2 + 6 + chip / 2 + 4, y, chip / 2, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    tx = x + (chip + 4) / 2;
  }
  ctx.fillStyle = '#fff';
  ctx.fillText(name, tx, y + 1);
  ctx.restore();
}
// roster.js - loads the fixed roster from data/roster.json and builds ready-to-use fighter objects:
// crops each face photo to a square canvas (faceSize x faceSize), samples a skin tone for the arms,
// and generates a cartoon face when a photo is missing.
// Fighter = { id, name, className, color, catchphrase, transform, face (canvas), hasPhoto, skin }.
// `transform` is null or 'gorilla' (turns into a gorilla at low HP, see CONFIG.forms).
// Imports: CONFIG, utils. Exports: loadRoster.

import { CONFIG } from '../config.js';
import { clamp, isHexColor } from '../utils.js';

const SKIN_TONES = ['#f6d3b3', '#efc29a', '#e0a878', '#c68c5d', '#a8744a', '#7d5233'];
const HAIR_TONES = ['#1d1410', '#2b1b0e', '#4a2e18', '#7a4a24', '#b07a3a', '#d9b45a'];

const FALLBACK = [
  { name: 'Aarav', className: 'bruiser',   color: '#e74c3c', catchphrase: 'Homework? Never heard of it!' },
  { name: 'Diya',  className: 'speedster', color: '#f1c40f', catchphrase: "Too slow, teacher's pet!" },
  { name: 'Kabir', className: 'thrower',   color: '#3498db', catchphrase: 'Incoming paper plane!' },
  { name: 'Meera', className: 'prefect',   color: '#2ecc71', catchphrase: 'Detention for you.' },
  { name: 'Rohan', className: 'bruiser',   color: '#9b59b6', catchphrase: 'Lunch money. Now.' },
  { name: 'Tara',  className: 'thrower',   color: '#e67e22', catchphrase: 'Chalk attack!' },
];

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'fighter';
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Only local files are allowed (no network requests to other sites).
function resolveFaceUrl(face) {
  if (typeof face !== 'string' || !face.trim()) return null;
  const f = face.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(f) || f.startsWith('//')) return null;
  const clean = f.replace(/^\.?\//, '');
  return clean.includes('/') ? clean : CONFIG.roster.facesDir + clean;
}

// Square crop around the face. Portrait photos are biased towards the top (faces sit high).
function cropFace(img, c) {
  const S = CONFIG.roster.faceSize;
  const w = img.naturalWidth, h = img.naturalHeight;
  const side = Math.min(w, h) / c.zoom;
  const offX = c.offsetX !== null ? c.offsetX : 0;
  const offY = c.offsetY !== null ? c.offsetY : (h > w ? -0.4 : 0);
  let sx = clamp((w - side) * (0.5 + 0.5 * offX), 0, Math.max(0, w - side));
  let sy = clamp((h - side) * (0.5 + 0.5 * offY), 0, Math.max(0, h - side));
  let src = img;
  let sSide = side;

  // Step-down scaling in halves keeps big phone photos from looking jagged.
  while (sSide / 2 >= S) {
    const half = Math.ceil(sSide / 2);
    const t = document.createElement('canvas');
    t.width = t.height = half;
    const tc = t.getContext('2d');
    tc.imageSmoothingQuality = 'high';
    tc.drawImage(src, sx, sy, sSide, sSide, 0, 0, half, half);
    src = t; sx = 0; sy = 0; sSide = half;
  }

  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, sx, sy, sSide, sSide, 0, 0, S, S);
  return cv;
}

function toHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// Average colour of the cheek/nose area, used for hands and arms. Falls back to a default tone.
function sampleSkin(cv) {
  try {
    const S = cv.width;
    const x = Math.floor(S * 0.38), y = Math.floor(S * 0.5);
    const w = Math.max(1, Math.floor(S * 0.24)), h = Math.max(1, Math.floor(S * 0.16));
    const d = cv.getContext('2d').getImageData(x, y, w, h).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    if (!n) return CONFIG.sprite.skinDefault;
    r /= n; g /= n; b /= n;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < 70 || lum > 240) return CONFIG.sprite.skinDefault;
    return toHex(r, g, b);
  } catch (_) {
    return CONFIG.sprite.skinDefault;
  }
}

// Simple cartoon face used when a fighter has no photo yet.
function makeCartoonFace(c) {
  const S = CONFIG.roster.faceSize;
  const h = hashStr(c.name);
  const skin = SKIN_TONES[h % SKIN_TONES.length];
  const hair = HAIR_TONES[(h >>> 5) % HAIR_TONES.length];
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.ellipse(S / 2, S * 0.16, S * 0.6, S * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const ex of [0.35, 0.65]) {
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.ellipse(S * ex, S * 0.52, S * 0.09, S * 0.11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2b1b0e';
    ctx.beginPath(); ctx.arc(S * (ex + 0.015), S * 0.54, S * 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,90,90,0.28)';
    ctx.beginPath(); ctx.arc(S * (ex + (ex < 0.5 ? -0.08 : 0.08)), S * 0.68, S * 0.07, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#2b1b0e';
  ctx.lineWidth = S * 0.035;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(S / 2, S * 0.64, S * 0.14, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  return { canvas: cv, skin };
}

function normalize(list, warn) {
  const used = new Set();
  const out = [];
  for (let i = 0; i < list.length && out.length < CONFIG.roster.max; i++) {
    const c = list[i] || {};
    const name = String(c.name || '').trim().slice(0, CONFIG.roster.nameMax);
    if (!name) { warn('Roster entry #' + (i + 1) + ' has no name and was skipped.'); continue; }

    const base = slug(c.id || name);
    let id = base;
    let n = 2;
    while (used.has(id)) id = base + '-' + n++;
    used.add(id);

    const cls = String(c.className || c.class || '').toLowerCase();
    if (!CONFIG.classOptions.includes(cls)) warn(name + ': className "' + cls + '" is not valid, using bruiser.');

    const tf = String(c.transform || '').toLowerCase();
    if (tf && !CONFIG.forms[tf]) warn(name + ': transform "' + tf + '" is not known (try "gorilla").');

    out.push({
      id,
      name,
      className: CONFIG.classOptions.includes(cls) ? cls : 'bruiser',
      color: isHexColor(c.color) ? c.color : CONFIG.roster.defaultColor,
      catchphrase: String(c.catchphrase || '').slice(0, CONFIG.roster.catchphraseMax),
      transform: CONFIG.forms[tf] ? tf : null,
      face: c.face,
      zoom: Number.isFinite(c.zoom) ? clamp(c.zoom, 1, 4) : 1,
      offsetX: Number.isFinite(c.offsetX) ? clamp(c.offsetX, -1, 1) : null,
      offsetY: Number.isFinite(c.offsetY) ? clamp(c.offsetY, -1, 1) : null,
      skin: isHexColor(c.skin) ? c.skin : null,
    });
  }
  return out;
}

async function buildFighter(c, warn) {
  let face = null;
  let skin = c.skin;
  let hasPhoto = false;

  const url = resolveFaceUrl(c.face);
  if (url) {
    const img = await loadImage(url);
    if (img && img.naturalWidth > 0) {
      face = cropFace(img, c);
      hasPhoto = true;
      if (!skin) skin = sampleSkin(face);
    } else {
      warn(c.name + ': face image "' + url + '" could not be loaded (check the file name and capitalisation).');
    }
  }
  if (!face) {
    const cartoon = makeCartoonFace(c);
    face = cartoon.canvas;
    if (!skin) skin = cartoon.skin;
  }

  return {
    id: c.id, name: c.name, className: c.className, color: c.color,
    catchphrase: c.catchphrase, transform: c.transform, face, hasPhoto, skin: skin || CONFIG.sprite.skinDefault,
  };
}

// Loads data/roster.json and builds every fighter (one photo at a time, to keep memory low on phones).
// onProgress(done, total) is optional. Returns { roster, warnings }.
export async function loadRoster(onProgress) {
  const warnings = [];
  const warn = (m) => { warnings.push(m); console.warn('[roster] ' + m); };

  let data = null;
  try {
    const res = await fetch(CONFIG.roster.file, { cache: 'no-cache' });
    if (res.ok) data = await res.json();
    else warn('Could not load ' + CONFIG.roster.file + ' (HTTP ' + res.status + ').');
  } catch (e) {
    warn('Could not read ' + CONFIG.roster.file + ': ' + (e && e.message ? e.message : e));
  }

  const raw = Array.isArray(data) ? data : data && Array.isArray(data.characters) ? data.characters : [];
  let list = normalize(raw, warn);
  if (list.length < CONFIG.roster.min) {
    warn('Roster needs at least ' + CONFIG.roster.min + ' valid fighters. Using built-in placeholders.');
    list = normalize(FALLBACK, warn);
  }

  const roster = [];
  for (let i = 0; i < list.length; i++) {
    roster.push(await buildFighter(list[i], warn));
    if (onProgress) onProgress(i + 1, list.length);
  }
  return { roster, warnings };
}
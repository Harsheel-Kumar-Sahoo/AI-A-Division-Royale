// storage.js - safe localStorage wrapper: settings, roster, high scores, default roster loading.
// Works even if localStorage is blocked (private mode) by falling back to memory.
// Imports: CONFIG, utils. Exports: storage functions (named).

import { CONFIG } from '../config.js';
import { deepMerge, isHexColor, uid } from '../utils.js';

const memory = new Map();

function key(name) { return CONFIG.storagePrefix + name; }

export function loadJSON(name, fallback = null) {
  try {
    const raw = localStorage.getItem(key(name));
    if (raw !== null) return JSON.parse(raw);
  } catch (_) { /* fall through to memory */ }
  return memory.has(name) ? memory.get(name) : fallback;
}

export function saveJSON(name, value) {
  memory.set(name, value);
  try {
    localStorage.setItem(key(name), JSON.stringify(value));
    return true;
  } catch (_) {
    return false; // quota exceeded or blocked
  }
}

export function removeKey(name) {
  memory.delete(name);
  try { localStorage.removeItem(key(name)); } catch (_) { /* ignore */ }
}

// ---------- Settings ----------
export function loadSettings() {
  return deepMerge(CONFIG.defaults.settings, loadJSON('settings', {}));
}
export function saveSettings(settings) { return saveJSON('settings', settings); }

// ---------- Roster ----------
export function sanitizeCharacter(c, index = 0) {
  const cls = CONFIG.classOptions.includes(c && c.className) ? c.className : 'bruiser';
  return {
    id: c && typeof c.id === 'string' && c.id ? c.id : uid('c'),
    name: String((c && c.name) || 'Student ' + (index + 1)).slice(0, CONFIG.roster.nameMax),
    className: cls,
    color: c && isHexColor(c.color) ? c.color : CONFIG.roster.defaultColor,
    catchphrase: String((c && c.catchphrase) || '').slice(0, CONFIG.roster.catchphraseMax),
    face: c && typeof c.face === 'string' && c.face.startsWith('data:image/') ? c.face : null,
  };
}

export function sanitizeRoster(data) {
  const list = Array.isArray(data) ? data : data && Array.isArray(data.characters) ? data.characters : [];
  return list.slice(0, CONFIG.roster.max).map((c, i) => sanitizeCharacter(c, i));
}

export function loadRoster() {
  const stored = loadJSON('roster', null);
  const roster = sanitizeRoster(stored);
  return roster.length >= CONFIG.roster.min ? roster : null;
}
export function saveRoster(roster) { return saveJSON('roster', roster); }

// Embedded copy of data/default-roster.json, used if the fetch fails (e.g. offline or odd hosting).
const FALLBACK_ROSTER = [
  ['Aarav', 'bruiser',   '#e74c3c', 'Homework? Never heard of it!'],
  ['Diya',  'speedster', '#f1c40f', "Too slow, teacher's pet!"],
  ['Kabir', 'thrower',   '#3498db', 'Incoming paper plane!'],
  ['Meera', 'prefect',   '#2ecc71', 'Detention for you.'],
  ['Rohan', 'bruiser',   '#9b59b6', 'Lunch money. Now.'],
  ['Tara',  'thrower',   '#e67e22', 'Chalk attack!'],
].map(([name, className, color, catchphrase], i) => ({
  id: 'c' + (i + 1), name, className, color, catchphrase, face: null,
}));

export async function loadDefaultRoster() {
  try {
    const res = await fetch('data/default-roster.json', { cache: 'no-cache' });
    if (res.ok) {
      const roster = sanitizeRoster(await res.json());
      if (roster.length >= CONFIG.roster.min) return roster;
    }
  } catch (_) { /* use fallback */ }
  return sanitizeRoster(FALLBACK_ROSTER);
}

// Returns the saved roster, or loads + saves the default one on first run.
export async function ensureRoster() {
  const existing = loadRoster();
  if (existing) return existing;
  const def = await loadDefaultRoster();
  saveRoster(def);
  return def;
}

// ---------- High scores ----------
export function getHighScores() {
  const list = loadJSON('highScores', []);
  return Array.isArray(list) ? list : [];
}

// entry: { character, wave, kills, maxCombo, time }. Returns rank index (0-based) or -1 if it did not make the board.
export function addHighScore(entry) {
  const list = getHighScores();
  const item = Object.assign({ date: Date.now() }, entry);
  list.push(item);
  list.sort((a, b) => b.wave - a.wave || b.kills - a.kills || b.time - a.time);
  const trimmed = list.slice(0, CONFIG.highScores.max);
  saveJSON('highScores', trimmed);
  return trimmed.indexOf(item);
}

export function clearAll() {
  for (const n of ['settings', 'roster', 'highScores']) removeKey(n);
}
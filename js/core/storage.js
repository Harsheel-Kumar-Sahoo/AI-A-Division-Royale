// storage.js - safe localStorage wrapper for settings and high scores.
// (The roster is NOT stored here any more: it is fixed in data/roster.json, see roster.js.)
// Works even if localStorage is blocked (private mode) by falling back to memory.
// Imports: CONFIG, utils. Exports: storage functions (named).

import { CONFIG } from '../config.js';
import { deepMerge } from '../utils.js';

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
  for (const n of ['settings', 'highScores', 'roster']) removeKey(n); // 'roster' removes any Stage 1 leftovers
}
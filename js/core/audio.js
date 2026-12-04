// audio.js - Web Audio engine: every sound effect AND the chiptune music are synthesized (no files).
// Starts only after the first user interaction. Respects the Sound and Music settings.
// Music: three looping tracks ('menu', 'battle', 'boss') scheduled a little ahead of time; main.js picks the
// track from the current scene via setTrack(). Imports: CONFIG. Exports: AudioEngine.
//
//   game.audio.play('punch')     sfx names: punch kick hit block swing jump land special pickup ko deny
//                                          waveStart bossIntro victory gameOver ui
//   game.audio.setTrack('boss')  null = silence, undefined = leave as is

import { CONFIG } from '../config.js';

// ---------- sound effects: small recipes using a.tone(freq, dur, opts) and a.noise(dur, opts) ----------
const SFX = {
  punch(a) { a.noise(0.08, { type: 'lowpass', freq: 1800, vol: 0.5 }); a.tone(170, 0.1, { type: 'sine', to: 60, vol: 0.55 }); },
  kick(a)  { a.noise(0.12, { type: 'lowpass', freq: 1200, vol: 0.6 }); a.tone(130, 0.16, { type: 'triangle', to: 40, vol: 0.7 }); },
  hit(a)   { a.noise(0.06, { type: 'highpass', freq: 1500, vol: 0.4 }); a.tone(320, 0.08, { type: 'square', to: 100, vol: 0.25 }); },
  block(a) { a.tone(900, 0.1, { type: 'triangle', to: 800, vol: 0.3 }); a.tone(1350, 0.08, { type: 'triangle', to: 1200, vol: 0.2, delay: 0.01 }); },
  swing(a) { a.noise(0.09, { type: 'highpass', freq: 1800, to: 4000, vol: 0.12 }); },
  jump(a)  { a.tone(260, 0.12, { type: 'square', to: 520, vol: 0.18 }); },
  land(a)  { a.noise(0.06, { type: 'lowpass', freq: 500, vol: 0.3 }); },
  special(a) {
    a.noise(0.5, { type: 'lowpass', freq: 3000, to: 200, vol: 0.5 });
    a.tone(90, 0.4, { type: 'sawtooth', to: 420, vol: 0.25 });
    a.tone(120, 0.6, { type: 'sine', to: 28, vol: 0.8, delay: 0.05 });
  },
  pickup(a) { [660, 880, 1320].forEach((f, i) => a.tone(f, 0.08, { type: 'square', vol: 0.18, delay: i * 0.07 })); },
  ko(a)    { a.tone(420, 0.5, { type: 'sawtooth', to: 60, vol: 0.35 }); a.noise(0.3, { type: 'lowpass', freq: 1500, to: 200, vol: 0.5 }); },
  deny(a)  { a.tone(150, 0.09, { type: 'square', vol: 0.15 }); },
  ui(a)    { a.tone(880, 0.05, { type: 'square', vol: 0.12 }); },
  waveStart(a) { [440, 554, 659].forEach((f, i) => a.tone(f, 0.14, { type: 'square', vol: 0.2, delay: i * 0.12 })); },
  bossIntro(a) { a.tone(55, 0.9, { type: 'sawtooth', to: 45, vol: 0.5 }); a.tone(110, 0.6, { type: 'square', to: 80, vol: 0.2, delay: 0.1 }); },
  victory(a) { [523, 659, 784, 1047].forEach((f, i) => a.tone(f, 0.2, { type: 'square', vol: 0.2, delay: i * 0.15 })); },
  gameOver(a) { [440, 392, 330, 262].forEach((f, i) => a.tone(f, 0.26, { type: 'triangle', vol: 0.35, delay: i * 0.22 })); },
};

// ---------- music data ----------
const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (tok) => {
  const m = /^([A-G])(#|b)?(\d)$/.exec(tok);
  if (!m) return 0;
  return 12 * (Number(m[3]) + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Each string is one bar of 16 sixteenth-note steps: a note name or '.' for a rest (short bars are padded).
function bars(list) {
  const out = [];
  for (const s of list) {
    const t = s.trim().split(/\s+/);
    for (let i = 0; i < 16; i++) out.push(t[i] && t[i] !== '.' ? midi(t[i]) : 0);
  }
  return out;
}

function track(o) {
  return {
    bpm: o.bpm,
    length: 64, // 4 bars
    lead: bars(o.lead),
    chords: o.chords.map(([root, q]) => ({ root: midi(root), iv: q === 'm' ? [0, 3, 7] : [0, 4, 7] })),
    bass: o.bass,        // 16 steps: semitone offset from the chord root, or null
    arpEvery: o.arpEvery,
    kick: o.kick, snare: o.snare, hat: o.hat,
  };
}

const TRACKS = {
  // calm and bouncy (C major)
  menu: track({
    bpm: 108,
    chords: [['C2', 'M'], ['A1', 'm'], ['F1', 'M'], ['G1', 'M']],
    lead: [
      'E5 . G5 . E5 . C5 . D5 . E5 . G5 . . .',
      'C5 . E5 . A5 . E5 . C5 . E5 . D5 . . .',
      'A5 . C6 . A5 . F5 . G5 . A5 . F5 . . .',
      'G5 . B5 . D6 . B5 . G5 . A5 . B5 . . .',
    ],
    bass: [0, null, null, null, 7, null, null, null, 0, null, null, null, 7, null, 0, null],
    arpEvery: 2,
    kick:  'x.......x.......',
    snare: '....x.......x...',
    hat:   '..x...x...x...x.',
  }),
  // driving fight music (A minor)
  battle: track({
    bpm: 150,
    chords: [['A1', 'm'], ['F1', 'M'], ['C2', 'M'], ['G1', 'M']],
    lead: [
      'A5 . . C6 . . E6 . D6 . C6 . . A5 . .',
      'A5 . . C6 . . F6 . E6 . C6 . . A5 . .',
      'G5 . . C6 . . E6 . D6 . C6 . . G5 . .',
      'G5 . . B5 . . D6 . C6 . B5 . . D6 . E6',
    ],
    bass: [0, null, 0, 12, 0, null, 0, 12, 0, null, 0, 12, 0, null, 7, 12],
    arpEvery: 2,
    kick:  'x...x...x...x...',
    snare: '....x.......x...',
    hat:   'x.x.x.x.x.x.x.x.',
  }),
  // fast and dark (D minor)
  boss: track({
    bpm: 172,
    chords: [['D2', 'm'], ['Bb1', 'M'], ['G1', 'm'], ['A1', 'M']],
    lead: [
      'D6 . D6 F6 . D6 . A5 . D6 . F6 . A6 . G6',
      'Bb5 . Bb5 D6 . Bb5 . F5 . Bb5 . D6 . F6 . E6',
      'G5 . G5 Bb5 . G5 . D5 . G5 . Bb5 . D6 . C6',
      'A5 . C#6 E6 . A5 . E5 . A5 . C#6 . E6 . G6',
    ],
    bass: [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 12, 7, 12],
    arpEvery: 1,
    kick:  'x..xx..xx..xx.x.',
    snare: '....x.......x..x',
    hat:   'xxxxxxxxxxxxxxxx',
  }),
};

export class AudioEngine {
  constructor(settings, save) {
    this.settings = settings;
    this.save = save || (() => {});
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuf = null;
    this.lastPlay = {};
    this.track = null;     // wanted track name
    this.playing = null;   // track the scheduler is currently running
    this.step = 0;
    this.nextT = 0;
    this.timer = null;
    this.duck = 1;         // music volume multiplier (lowered while paused)
  }

  get enabled() { return this.settings.sound !== false; }
  get musicEnabled() { return this.settings.music !== false; }

  // Browsers (especially iOS) only allow audio inside a user gesture, so listen on several event types.
  attach() {
    const events = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
    const handler = () => this.unlock();
    for (const e of events) window.addEventListener(e, handler, true);
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
      } else if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        const comp = this.ctx.createDynamicsCompressor();
        this.sfxGain.connect(this.master);
        this.musicGain.connect(this.master);
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
        this.applyVolume();
        this.timer = setInterval(() => this._tick(), 50);
      } catch (_) {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => {});
  }

  applyVolume() {
    if (!this.master) return;
    this.master.gain.value = this.enabled ? CONFIG.audio.master : 0;
    this.sfxGain.gain.value = CONFIG.audio.sfx;
    this.musicGain.gain.value = this.musicEnabled ? CONFIG.audio.music * this.duck : 0;
  }

  toggleSound() {
    this.settings.sound = !this.enabled;
    this.applyVolume();
    this.save();
    return this.enabled;
  }

  toggleMusic() {
    this.settings.music = !this.musicEnabled;
    this.applyVolume();
    this.save();
    return this.musicEnabled;
  }

  // Lowers the music (pause menu)
  setDuck(on) {
    this.duck = on ? 0.3 : 1;
    this.applyVolume();
  }

  // name: 'menu' | 'battle' | 'boss' | null (silence) | undefined (leave as it is)
  setTrack(name) {
    if (name === undefined) return;
    this.track = name && TRACKS[name] ? name : null;
  }

  play(name) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.enabled) return;
    const now = performance.now();
    if (now - (this.lastPlay[name] || 0) < 35) return; // avoid stacking the same sound in one frame
    this.lastPlay[name] = now;
    const fn = SFX[name];
    if (fn) fn(this);
  }

  // ---------- music scheduler ----------
  _tick() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const T = this.track ? TRACKS[this.track] : null;
    if (!T || !this.enabled || !this.musicEnabled) { this.playing = null; return; }
    if (this.playing !== this.track) {
      this.playing = this.track;
      this.step = 0;
      this.nextT = ctx.currentTime + 0.06;
    }
    if (this.nextT < ctx.currentTime - 0.3) this.nextT = ctx.currentTime + 0.06; // fell behind (background tab)
    const stepDur = 60 / T.bpm / 4;
    while (this.nextT < ctx.currentTime + 0.25) {
      this._playStep(T, this.step, this.nextT, stepDur);
      this.step = (this.step + 1) % T.length;
      this.nextT += stepDur;
    }
  }

  _playStep(T, i, t, d) {
    const delay = Math.max(0, t - this.ctx.currentTime);
    const bus = this.musicGain;
    const s = i % 16;
    const ch = T.chords[Math.floor(i / 16) % 4];

    const lead = T.lead[i];
    if (lead) this.tone(hz(lead), d * 1.7, { type: 'square', vol: 0.075, delay, bus });

    const bo = T.bass[s];
    if (bo !== null && bo !== undefined) this.tone(hz(ch.root + bo), d * 1.8, { type: 'triangle', vol: 0.2, delay, bus });

    if (i % T.arpEvery === 0) {
      const k = Math.floor(i / T.arpEvery) % 4;
      const iv = ch.iv[[0, 1, 2, 1][k]];
      this.tone(hz(ch.root + 24 + iv), d * T.arpEvery * 0.8, { type: 'square', vol: 0.03, delay, bus });
    }

    if (T.kick[s] === 'x') this.tone(160, 0.12, { type: 'sine', to: 45, vol: 0.3, delay, bus });
    if (T.snare[s] === 'x') {
      this.noise(0.1, { type: 'highpass', freq: 1800, vol: 0.13, delay, bus });
      this.tone(200, 0.05, { type: 'triangle', vol: 0.08, delay, bus });
    }
    if (T.hat[s] === 'x') this.noise(0.03, { type: 'highpass', freq: 6000, vol: 0.05, delay, bus });
  }

  // ---------- synth primitives ----------
  tone(freq, dur, o = {}) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t0 + dur);
    const v = o.vol === undefined ? 0.3 : o.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(o.bus || this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  noise(dur, o = {}) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    f.frequency.setValueAtTime(o.freq || 1500, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
    const g = ctx.createGain();
    const v = o.vol === undefined ? 0.3 : o.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(o.bus || this.sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }
}
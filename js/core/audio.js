// audio.js - Web Audio engine: every sound effect is synthesized (no files). Starts only after the first user
// interaction. Respects the sound setting (M key / pause menu). Music loop arrives in Stage 6.
// Imports: CONFIG. Exports: AudioEngine.
//
//   game.audio.play('punch')     sfx names: punch kick hit block swing jump land special pickup ko deny
//                                          waveStart bossIntro victory gameOver ui

import { CONFIG } from '../config.js';

// Each effect is a small recipe using a.tone(freq, dur, {type, to, vol, delay}) and a.noise(dur, {type, freq, to, vol, delay}).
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

export class AudioEngine {
  constructor(settings, save) {
    this.settings = settings;
    this.save = save || (() => {});
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.lastPlay = {};
  }

  get enabled() { return this.settings.sound !== false; }

  // Browsers (especially iOS) only allow audio inside a user gesture, so listen on several event types.
  attach() {
    const events = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
    const handler = () => {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') {
        for (const e of events) window.removeEventListener(e, handler, true);
      }
    };
    for (const e of events) window.addEventListener(e, handler, true);
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        const comp = this.ctx.createDynamicsCompressor();
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
        this.applyVolume();
      } catch (_) {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  applyVolume() {
    if (this.master) this.master.gain.value = this.enabled ? CONFIG.audio.master * CONFIG.audio.sfx : 0;
  }

  toggleSound() {
    this.settings.sound = !this.enabled;
    this.applyVolume();
    this.save();
    return this.enabled;
  }

  play(name) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.enabled) return;
    const now = performance.now();
    if (now - (this.lastPlay[name] || 0) < 35) return; // avoid stacking the same sound in one frame
    this.lastPlay[name] = now;
    const fn = SFX[name];
    if (fn) fn(this);
  }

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
    g.connect(this.master);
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
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }
}
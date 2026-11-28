// sprite-animator.js - frame timing for one sprite: which animation is playing and which frame to show.
// Imports: CONFIG. Exports: SpriteAnimator.
//
//   const an = new SpriteAnimator();
//   an.play('punch', { fit: 0.3 })   // stretch/squash a one-shot animation to last 0.3s
//   an.update(dt);  an.frame; an.done; an.name

import { CONFIG } from '../config.js';

export class SpriteAnimator {
  constructor(defs = CONFIG.sprite.animations) {
    this.defs = defs;
    this.name = 'idle';
    this.def = defs.idle;
    this.time = 0;
    this.speed = 1;
    this.frame = 0;
    this.done = false;
  }

  // Switches animation. Same animation is ignored unless restart is true.
  play(name, opts = {}) {
    if (!this.defs[name]) name = 'idle';
    if (name === this.name && !opts.restart && opts.fit === undefined) return;
    this.name = name;
    this.def = this.defs[name];
    this.time = 0;
    this.frame = 0;
    this.done = false;
    const natural = this.def.frames / this.def.fps;
    this.speed = opts.fit && !this.def.loop ? natural / opts.fit : (opts.speed || 1);
  }

  update(dt) {
    const d = this.def;
    this.time += dt * this.speed;
    const f = this.time * d.fps;
    if (d.loop) {
      this.frame = Math.floor(f) % d.frames;
      this.done = false;
    } else {
      this.frame = Math.min(Math.floor(f), d.frames - 1);
      this.done = f >= d.frames;
    }
  }
}
// camera.js - screen shake and hit-pause (a few frozen frames on impact). The scene translates the
// world by (x, y) every frame and skips its world update while `pause > 0`.
// Imports: nothing. Exports: Camera.

export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.pause = 0;
    this._mag = 0;
    this._dur = 1;
    this._t = 0;
  }

  _current() { return this._t > 0 ? this._mag * (this._t / this._dur) : 0; }

  // A stronger shake replaces a weaker one that is still running.
  shake(mag, dur = 0.25) {
    if (mag >= this._current()) {
      this._mag = mag;
      this._dur = Math.max(0.01, dur);
      this._t = dur;
    }
  }

  hitPause(sec) { this.pause = Math.max(this.pause, sec); }

  // dt = real frame time (not slowed down)
  update(dt) {
    if (this.pause > 0) this.pause = Math.max(0, this.pause - dt);
    if (this._t > 0) {
      this._t -= dt;
      const k = this._current();
      this.x = (Math.random() * 2 - 1) * k;
      this.y = (Math.random() * 2 - 1) * k;
    } else {
      this.x = 0;
      this.y = 0;
    }
  }

  reset() { this.x = this.y = this.pause = this._t = 0; }
}
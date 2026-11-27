// scene-manager.js - scene state machine with a stack (for overlays like pause).
// Scenes implement: enter(params), update(dt), render(ctx), exit(), pause(), resume(result).
// Scene changes requested during update are applied safely between updates.
// Imports: nothing. Exports: Scene (base class), SceneManager.

export class Scene {
  constructor(game) {
    this.game = game;
    this.name = '';
    this.overlay = false; // true = scene underneath is still drawn (e.g. pause)
  }
  enter(params) {}
  update(dt) {}
  render(ctx) {}
  exit() {}
  pause() {}
  resume(result) {}
}

export class SceneManager {
  constructor(game) {
    this.game = game;
    this.registry = new Map();
    this.stack = [];
    this._queue = [];
  }

  register(name, SceneClass) { this.registry.set(name, SceneClass); }
  has(name) { return this.registry.has(name); }
  get current() { return this.stack[this.stack.length - 1] || null; }

  // Replace everything with a new scene
  go(name, params) { this._queue.push({ type: 'go', name, params }); }
  // Push an overlay scene on top (pauses the one below)
  push(name, params) { this._queue.push({ type: 'push', name, params }); }
  // Remove the top scene and resume the one below
  pop(result) { this._queue.push({ type: 'pop', result }); }

  _create(name) {
    const Cls = this.registry.get(name);
    if (!Cls) throw new Error('Unknown scene: ' + name);
    const scene = new Cls(this.game);
    scene.name = name;
    return scene;
  }

  _applyQueue() {
    while (this._queue.length) {
      const cmd = this._queue.shift();
      if (cmd.type === 'go') {
        while (this.stack.length) this.stack.pop().exit();
        const s = this._create(cmd.name);
        this.stack.push(s);
        s.enter(cmd.params);
      } else if (cmd.type === 'push') {
        const top = this.current;
        if (top) top.pause();
        const s = this._create(cmd.name);
        this.stack.push(s);
        s.enter(cmd.params);
      } else if (cmd.type === 'pop') {
        const top = this.stack.pop();
        if (top) top.exit();
        const below = this.current;
        if (below) below.resume(cmd.result);
      }
    }
  }

  update(dt) {
    this._applyQueue();
    const top = this.current;
    if (top) top.update(dt);
    this._applyQueue();
  }

  render(ctx) {
    // Find the lowest scene that must be drawn (walk down through overlays)
    let start = this.stack.length - 1;
    while (start > 0 && this.stack[start].overlay) start--;
    for (let i = Math.max(0, start); i < this.stack.length; i++) this.stack[i].render(ctx);
  }
}
// main.js - entry point: boots all systems, creates the shared `game` services object,
// runs the fixed-timestep (60 Hz) update loop with requestAnimationFrame rendering.
// Imports: config, core modules, ui modules, scenes. Exports: nothing.

import { CONFIG } from './config.js';
import { Renderer } from './core/renderer.js';
import { Input } from './core/input.js';
import { SceneManager } from './core/scene-manager.js';
import * as storage from './core/storage.js';
import { TouchControls } from './ui/touch-controls.js';
import { initRotateOverlay, initFullscreenButton, tryLockLandscape } from './ui/rotate-overlay.js';
import { MenuScene } from './scenes/menu-scene.js';

// Block scrolling, pinch zoom, text selection and long-press menus during play
// (form fields and .scrollable panels stay usable for the roster editor).
function lockGestures() {
  const allowed = (t) => !!(t && t.closest && t.closest('input, textarea, select, [contenteditable], .scrollable'));
  document.addEventListener('touchmove', (e) => { if (!allowed(e.target)) e.preventDefault(); }, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(ev, (e) => e.preventDefault());
  }
  document.addEventListener('contextmenu', (e) => { if (!allowed(e.target)) e.preventDefault(); });
  document.addEventListener('selectstart', (e) => { if (!allowed(e.target)) e.preventDefault(); });
  document.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  let lastEnd = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastEnd < 300 && !allowed(e.target)) e.preventDefault(); // stop double-tap zoom
    lastEnd = now;
  }, { passive: false });
}

async function boot() {
  const canvas = document.getElementById('game');
  const renderer = new Renderer(canvas, CONFIG.view);
  const input = new Input(CONFIG, canvas, (x, y) => renderer.toLogical(x, y));
  const touch = new TouchControls(document.getElementById('touch-layer'), CONFIG.touch);
  input.setTouchSource(touch.state);

  let resetTiming = true;
  const rotate = initRotateOverlay({ onChange: () => { resetTiming = true; } });
  initFullscreenButton(document.getElementById('fs-btn'));
  input.onFirstInteraction(() => { tryLockLandscape(); });
  lockGestures();

  const game = {
    config: CONFIG,
    renderer,
    input,
    touch,
    storage,
    rotate,
    audio: null, // added in Stage 3
    domLayer: document.getElementById('dom-layer'),
    settings: storage.loadSettings(),
    roster: await storage.ensureRoster(),
    scenes: null,
    alpha: 0, // interpolation factor (0..1) between fixed steps, available to render()
  };
  game.scenes = new SceneManager(game);
  game.scenes.register('menu', MenuScene);
  game.scenes.go('menu');

  const STEP = CONFIG.loop.step;
  const MAX_STEPS = CONFIG.loop.maxSteps;
  const MAX_FRAME = CONFIG.loop.maxFrameTime;
  let last = 0;
  let acc = 0;

  function frame(now) {
    requestAnimationFrame(frame);

    if (resetTiming || !last) { last = now; acc = 0; resetTiming = false; }
    let ft = (now - last) / 1000;
    last = now;
    if (ft > MAX_FRAME) ft = MAX_FRAME;

    if (rotate.isPortrait() || document.hidden) { acc = 0; return; }

    acc += ft;
    let steps = 0;
    while (acc >= STEP && steps < MAX_STEPS) {
      input.update();
      game.scenes.update(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS) acc = 0; // too far behind: drop the backlog instead of spiralling

    game.alpha = acc / STEP;
    renderer.begin();
    game.scenes.render(renderer.ctx);
  }

  document.getElementById('boot-msg').classList.add('hidden');
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  const msg = document.getElementById('boot-msg');
  msg.classList.remove('hidden');
  msg.textContent = 'Something went wrong while starting the game: ' + (err && err.message ? err.message : err);
});
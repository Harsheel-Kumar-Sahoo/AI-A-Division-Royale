// main.js - entry point: boots all systems, loads the fixed roster (data/roster.json + face photos),
// creates the shared `game` services object, picks the music for the current scene, and runs the
// fixed-timestep (60 Hz) update loop with requestAnimationFrame rendering.
// Imports: config, core modules, systems, ui modules, scenes. Exports: nothing.

import { CONFIG } from './config.js';
import { Renderer } from './core/renderer.js';
import { Input } from './core/input.js';
import { SceneManager } from './core/scene-manager.js';
import { AudioEngine } from './core/audio.js';
import * as storage from './core/storage.js';
import { loadRoster } from './core/roster.js';
import { SpriteFactory } from './systems/sprite-factory.js';
import { TouchControls } from './ui/touch-controls.js';
import { initRotateOverlay, initFullscreenButton, tryLockLandscape } from './ui/rotate-overlay.js';
import { MenuScene } from './scenes/menu-scene.js';
import { SelectScene } from './scenes/select-scene.js';
import { GameScene } from './scenes/game-scene.js';
import { DuelScene } from './scenes/duel-scene.js';
import { PauseScene } from './scenes/pause-scene.js';
import { SettingsScene } from './scenes/settings-scene.js';
import { UpgradeScene } from './scenes/upgrade-scene.js';
import { GameOverScene } from './scenes/gameover-scene.js';

// Block scrolling, pinch zoom, text selection and long-press menus during play
// (form fields and .scrollable panels stay usable).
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

const MENU_SCENES = new Set(['menu', 'select', 'settings', 'gameover']);

// Which music track the current scene wants: a name, null (silence) or undefined (keep whatever plays).
function musicFor(game) {
  const s = game.scenes.current;
  if (!s) return undefined;
  if (s.name === 'pause' || s.name === 'upgrade') return undefined;
  if (MENU_SCENES.has(s.name)) return 'menu';
  if (s.name === 'duel') return 'battle';
  if (s.name === 'game') {
    if (s.cine) return null; // boss entrance cinematic: quiet
    const b = s.bossFighter ? s.bossFighter() : null;
    return b && b.state !== 'ko' ? 'boss' : 'battle';
  }
  return undefined;
}

async function boot() {
  const bootMsg = document.getElementById('boot-msg');
  const canvas = document.getElementById('game');
  const renderer = new Renderer(canvas, CONFIG.view);
  const input = new Input(CONFIG, canvas, (x, y) => renderer.toLogical(x, y));
  const touch = new TouchControls(document.getElementById('touch-layer'), CONFIG.touch);
  input.setTouchSource(touch.state);

  const settings = storage.loadSettings();
  const audio = new AudioEngine(settings, () => storage.saveSettings(settings));
  audio.attach(); // unlocks after the first tap / key press

  let resetTiming = true;
  const rotate = initRotateOverlay({ onChange: () => { resetTiming = true; } });
  initFullscreenButton(document.getElementById('fs-btn'));
  input.onFirstInteraction(() => { tryLockLandscape(); });
  lockGestures();

  bootMsg.textContent = 'Loading fighters\u2026';
  const { roster } = await loadRoster((done, total) => {
    bootMsg.textContent = 'Loading fighters\u2026 ' + done + '/' + total;
  });

  const game = {
    config: CONFIG,
    renderer,
    input,
    touch,
    storage,
    rotate,
    audio,
    domLayer: document.getElementById('dom-layer'),
    settings,
    roster,                       // fixed fighters built from data/roster.json
    sprites: new SpriteFactory(), // sprite sheets, built on demand: game.sprites.get(fighter)
    scenes: null,
    alpha: 0, // interpolation factor (0..1) between fixed steps, available to render()
  };
  game.scenes = new SceneManager(game);
  game.scenes.register('menu', MenuScene);
  game.scenes.register('select', SelectScene);
  game.scenes.register('game', GameScene);
  game.scenes.register('duel', DuelScene);
  game.scenes.register('pause', PauseScene);
  game.scenes.register('settings', SettingsScene);
  game.scenes.register('upgrade', UpgradeScene);
  game.scenes.register('gameover', GameOverScene);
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

    audio.setTrack(musicFor(game));

    game.alpha = acc / STEP;
    renderer.begin();
    game.scenes.render(renderer.ctx);
  }

  bootMsg.classList.add('hidden');
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  const msg = document.getElementById('boot-msg');
  msg.classList.remove('hidden');
  msg.textContent = 'Something went wrong while starting the game: ' + (err && err.message ? err.message : err);
});
// rotate-overlay.js - shows the "please rotate" overlay in portrait, tries to lock landscape,
// and wires the fullscreen toggle button (SVG icon that switches between enter / exit).
// Imports: icon. Exports: initRotateOverlay, tryLockLandscape, initFullscreenButton.

import { icon } from './icons.js';

export function initRotateOverlay({ onChange } = {}) {
  const el = document.getElementById('rotate-overlay');
  let portrait = false;

  function check() {
    const vv = window.visualViewport;
    const w = vv ? vv.width : window.innerWidth;
    const h = vv ? vv.height : window.innerHeight;
    const p = h > w;
    if (p !== portrait) {
      portrait = p;
      el.classList.toggle('show', p);
      if (onChange) onChange(p);
    }
  }

  window.addEventListener('resize', check);
  window.addEventListener('orientationchange', () => {
    setTimeout(check, 100);
    setTimeout(check, 400);
  });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', check);
  check();

  return { isPortrait: () => portrait, check };
}

// Called after the first tap. Most browsers only allow this in fullscreen, so failures are expected.
export async function tryLockLandscape() {
  try {
    if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
  } catch (_) { /* not supported or not allowed: ignore */ }
}

export function initFullscreenButton(btn) {
  const root = document.documentElement;
  const req = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!req) { btn.hidden = true; return; } // e.g. iPhone Safari

  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const refresh = () => { btn.innerHTML = icon(isFull() ? 'fullscreenExit' : 'fullscreen'); };
  refresh();
  document.addEventListener('fullscreenchange', refresh);
  document.addEventListener('webkitfullscreenchange', refresh);

  btn.addEventListener('click', async () => {
    try {
      if (isFull()) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        await exit.call(document);
      } else {
        await req.call(root);
        await tryLockLandscape();
      }
    } catch (_) { /* ignore */ }
  });
}
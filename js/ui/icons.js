// icons.js - small inline SVG icon set (stroke icons that follow the current text colour).
// No emojis and no files. Size follows the parent's font-size (width/height = 1em).
// Imports: nothing. Exports: icon(name).

const PATHS = {
  // boxing glove
  punch:
    '<path d="M7 11V7a3 3 0 0 1 3-3h4.5A4.5 4.5 0 0 1 19 8.5V13a6 6 0 0 1-6 6h-1a5 5 0 0 1-5-5z"/>' +
    '<path d="M7 11.5h4a2 2 0 0 1 0 4H7"/><path d="M8 19v2h6v-2"/>',
  // boot
  kick:
    '<path d="M6 3h5.5v6.5l6.8 3a2.7 2.7 0 0 1 1.7 2.5V18H6z"/><path d="M6 21h14"/><path d="M11.5 6.5H9"/>',
  // lightning bolt
  special: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  // double chevron up
  jump: '<path d="m6 12 6-6 6 6"/><path d="m6 19 6-6 6 6"/>',
  // shield
  block: '<path d="M12 3 4.5 6v5.5c0 4.7 3.1 8 7.5 9.5 4.4-1.5 7.5-4.8 7.5-9.5V6z"/>',
  pause:
    '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/>' +
    '<rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>',
  fullscreen: '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>',
  fullscreenExit: '<path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>',
};

export function icon(name) {
  return '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    (PATHS[name] || '') + '</svg>';
}
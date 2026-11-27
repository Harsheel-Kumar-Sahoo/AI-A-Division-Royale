// renderer.js - owns the canvas: scales the 1280x720 logical view to fit the window (letterboxed),
// accounts for devicePixelRatio, and converts screen coordinates to logical coordinates.
// Imports: nothing. Exports: Renderer.

export class Renderer {
  constructor(canvas, view) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.width = view.width;
    this.height = view.height;
    this.maxDpr = view.maxDpr || 2;
    this.pxScale = 1;   // backing-store pixels per logical pixel
    this.cssScale = 1;  // CSS pixels per logical pixel
    this.dpr = 1;
    this.listeners = [];

    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', () => {
      setTimeout(this.resize, 100);
      setTimeout(this.resize, 400);
    });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', this.resize);
    this.resize();
  }

  onResize(fn) { this.listeners.push(fn); }

  resize() {
    const vv = window.visualViewport;
    const vw = Math.max(1, Math.floor(vv ? vv.width : window.innerWidth));
    const vh = Math.max(1, Math.floor(vv ? vv.height : window.innerHeight));

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--app-w', vw + 'px');
    rootStyle.setProperty('--app-h', vh + 'px');

    const scale = Math.min(vw / this.width, vh / this.height);
    const cssW = Math.max(1, Math.floor(this.width * scale));
    const cssH = Math.max(1, Math.floor(this.height * scale));
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);

    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';

    const bw = Math.round(cssW * dpr);
    const bh = Math.round(cssH * dpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }

    this.dpr = dpr;
    this.pxScale = bw / this.width;
    this.cssScale = cssW / this.width;
    rootStyle.setProperty('--stage-scale', String(this.cssScale));

    for (const fn of this.listeners) fn(this);
  }

  // Call at the start of every render: sets the logical-coordinate transform.
  begin() {
    const ctx = this.ctx;
    ctx.setTransform(this.pxScale, 0, 0, this.pxScale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
  }

  // Client (screen) pixel -> logical 1280x720 coordinate.
  toLogical(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * this.width,
      y: ((clientY - r.top) / r.height) * this.height,
    };
  }
}
// touch-controls.js - builds the virtual joystick and action buttons (multi-touch via pointer events).
// Exposes a plain `state` object that input.js reads. Shown only on touch devices, only when a scene asks.
// Imports: icon. Exports: TouchControls.

import { icon } from './icons.js';

const BUTTONS = [
  { action: 'punch',   icon: 'punch',   text: 'PUNCH' },
  { action: 'kick',    icon: 'kick',    text: 'KICK' },
  { action: 'special', icon: 'special', text: 'SPECIAL' },
  { action: 'jump',    icon: 'jump',    text: 'JUMP' },
  { action: 'block',   icon: 'block',   text: 'BLOCK' },
];

function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

export class TouchControls {
  constructor(layer, cfg) {
    this.layer = layer;
    this.cfg = cfg;
    this.enabled = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.wantVisible = false;
    this.joyId = null;
    this.origin = { x: 0, y: 0 };

    this.state = {
      axisX: 0, axisY: 0,
      left: false, right: false, up: false, down: false,
      held: { jump: false, punch: false, kick: false, special: false, block: false, pause: false },
      edge: {},
    };

    this._build();

    // Desktop browsers with a touch screen only get controls once a finger actually touches
    window.addEventListener('touchstart', () => {
      if (!this.enabled) { this.enabled = true; this._apply(); }
    }, { passive: true });
    window.addEventListener('resize', () => this._placeIdle());
  }

  setVisible(v) {
    this.wantVisible = v;
    if (!v) this._releaseAll();
    this._apply();
  }

  _apply() {
    this.layer.classList.toggle('visible', this.enabled && this.wantVisible);
  }

  _build() {
    const zone = el('div', 'tc-zone');
    const base = el('div', 'tc-joy-base');
    const knob = el('div', 'tc-joy-knob');
    base.appendChild(knob);
    const d = this.cfg.joystickRadius * 2;
    base.style.width = d + 'px';
    base.style.height = d + 'px';
    this.zone = zone;
    this.base = base;
    this.knob = knob;
    this.layer.append(zone, base);

    zone.addEventListener('pointerdown', (e) => this._joyStart(e));
    zone.addEventListener('pointermove', (e) => this._joyMove(e));
    zone.addEventListener('pointerup', (e) => this._joyEnd(e));
    zone.addEventListener('pointercancel', (e) => this._joyEnd(e));

    for (const b of BUTTONS) {
      const btn = el('button', 'tc-btn');
      btn.type = 'button';
      btn.dataset.action = b.action;
      btn.innerHTML = '<span class="tc-ico">' + icon(b.icon) + '</span><span class="tc-txt">' + b.text + '</span>';
      this._bindButton(btn, b.action);
      this.layer.appendChild(btn);
    }

    const pause = el('button', 'tc-btn tc-pause');
    pause.type = 'button';
    pause.dataset.action = 'pause';
    pause.setAttribute('aria-label', 'Pause');
    pause.innerHTML = icon('pause');
    this._bindButton(pause, 'pause');
    this.layer.appendChild(pause);

    this._placeIdle();
  }

  _bindButton(btn, action) {
    const press = (e) => {
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      this.state.held[action] = true;
      this.state.edge[action] = true;
      btn.classList.add('down');
    };
    const release = () => {
      this.state.held[action] = false;
      btn.classList.remove('down');
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Resting position of the joystick (bottom-left) when nobody is touching it
  _placeIdle() {
    if (this.joyId !== null) return;
    const r = this.cfg.joystickRadius;
    const h = window.innerHeight;
    this.base.style.left = Math.max(30, h * 0.08) + 'px';
    this.base.style.top = (h - r * 2 - h * 0.1) + 'px';
  }

  _joyStart(e) {
    if (this.joyId !== null) return;
    e.preventDefault();
    this.joyId = e.pointerId;
    try { this.zone.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    const r = this.cfg.joystickRadius;
    this.origin.x = e.clientX;
    this.origin.y = e.clientY;
    this.base.style.left = (e.clientX - r) + 'px';
    this.base.style.top = (e.clientY - r) + 'px';
    this.base.classList.add('active');
    this._joyMove(e);
  }

  _joyMove(e) {
    if (e.pointerId !== this.joyId) return;
    const r = this.cfg.joystickRadius;
    let dx = e.clientX - this.origin.x;
    let dy = e.clientY - this.origin.y;
    const len = Math.hypot(dx, dy);
    if (len > r) { dx *= r / len; dy *= r / len; }
    this.knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';

    let ax = dx / r;
    let ay = dy / r;
    if (Math.hypot(ax, ay) < this.cfg.deadzone) { ax = 0; ay = 0; }
    const mt = this.cfg.moveThreshold;
    const s = this.state;
    s.axisX = ax;
    s.axisY = ay;
    s.left = ax < -mt;
    s.right = ax > mt;
    s.up = ay < -0.6;
    s.down = ay > 0.6;
  }

  _joyEnd(e) {
    if (e.pointerId !== this.joyId) return;
    this._resetJoy();
  }

  _resetJoy() {
    this.joyId = null;
    const s = this.state;
    s.axisX = 0; s.axisY = 0;
    s.left = s.right = s.up = s.down = false;
    this.knob.style.transform = 'none';
    this.base.classList.remove('active');
    this._placeIdle();
  }

  _releaseAll() {
    this._resetJoy();
    for (const k of Object.keys(this.state.held)) this.state.held[k] = false;
    this.layer.querySelectorAll('.tc-btn.down').forEach((b) => b.classList.remove('down'));
  }
}
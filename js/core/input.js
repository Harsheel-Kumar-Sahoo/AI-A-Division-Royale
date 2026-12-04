// input.js - turns keyboard, touch and gamepad into unified action states so scenes never read raw events.
// Groups: 'p1', 'p2' (player actions) and 'menu' (navigation + a few utility keys). Also exposes a logical-coordinate pointer.
// Gamepad 1 drives p1, gamepad 2 drives p2; any pad drives the menu. rumble(group, ms, strong, weak) vibrates a pad.
// Imports: nothing. Exports: Input.
//
// Usage (once per fixed step, main.js calls input.update() first):
//   input.down('p1','punch')      held
//   input.pressed('p1','punch')   went down this step
//   input.released('p1','punch')  went up this step
//   input.axisX('p1')             -1..1 (analog if available)
//   input.menuPressed('confirm')
//   input.pointer                 {x,y,down,pressed,released,moved,type}

const GROUPS = ['p1', 'p2', 'menu'];
const PLAYER_ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'punch', 'kick', 'special', 'block'];
const MENU_ACTIONS = ['up', 'down', 'left', 'right', 'confirm', 'back', 'pause', 'tool', 'quit', 'mute'];

export class Input {
  constructor(config, canvas, toLogical) {
    this.cfg = config.controls;
    this.keymap = this.cfg.keys;
    this.toLogical = toLogical;

    this.keysDown = new Set();
    this.keyEdge = new Set();      // keys pressed since last update (so very short taps are never lost)
    this.blockKeys = new Set();    // keys we preventDefault on (arrows, space, backspace...)
    for (const g of GROUPS) {
      for (const list of Object.values(this.keymap[g])) for (const c of list) this.blockKeys.add(c);
    }

    this.cur = {};
    this.pressedMap = {};
    this.releasedMap = {};
    for (const g of GROUPS) {
      const actions = g === 'menu' ? MENU_ACTIONS : PLAYER_ACTIONS;
      this.cur[g] = {};
      this.pressedMap[g] = {};
      this.releasedMap[g] = {};
      for (const a of actions) {
        this.cur[g][a] = false;
        this.pressedMap[g][a] = false;
        this.releasedMap[g][a] = false;
      }
    }
    this.axis = { p1: 0, p2: 0 };
    this.touch = null;
    this.padCount = 0;
    this._padObjs = null;

    this.pointer = { x: -1, y: -1, down: false, pressed: false, released: false, moved: false, type: 'mouse' };
    this._pDown = false;
    this._pUp = false;
    this._pMoved = false;

    this.anyPressed = false;
    this._anyEdge = false;

    this._firstDone = false;
    this._firstCbs = [];

    this._bindKeyboard();
    this._bindPointer(canvas);
  }

  // ---------- public API ----------
  setTouchSource(state) { this.touch = state; }
  down(g, a) { return this.cur[g][a]; }
  pressed(g, a) { return this.pressedMap[g][a]; }
  released(g, a) { return this.releasedMap[g][a]; }
  axisX(g) { return this.axis[g] || 0; }
  menuDown(a) { return this.cur.menu[a]; }
  menuPressed(a) { return this.pressedMap.menu[a]; }

  // Runs fn on the first user interaction (audio unlock, orientation lock, ...).
  onFirstInteraction(fn) {
    if (this._firstDone) fn();
    else this._firstCbs.push(fn);
  }

  // Vibrates the gamepad that drives `group` ('p1' or 'p2'). Silently does nothing when unsupported.
  rumble(group, ms = 120, strong = 0.5, weak = 0.5) {
    const pad = this._padObjs && this._padObjs[group];
    if (!pad) return;
    const act = pad.vibrationActuator;
    if (!act || !act.playEffect) return;
    try {
      const r = act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak });
      if (r && r.catch) r.catch(() => {});
    } catch (_) { /* ignore */ }
  }

  // ---------- events ----------
  _fireFirst() {
    if (this._firstDone) return;
    this._firstDone = true;
    for (const fn of this._firstCbs) {
      try { fn(); } catch (_) { /* ignore */ }
    }
    this._firstCbs.length = 0;
  }

  _isTyping(e) {
    const t = e.target;
    return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      this._fireFirst();
      if (this._isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (this.blockKeys.has(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.keyEdge.add(e.code);
        this._anyEdge = true;
      }
      this.keysDown.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.keyEdge.clear();
    });
    window.addEventListener('pointerdown', () => this._fireFirst(), true);
  }

  _bindPointer(canvas) {
    const upd = (e) => {
      const p = this.toLogical(e.clientX, e.clientY);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      this.pointer.type = e.pointerType || 'mouse';
    };
    canvas.addEventListener('pointerdown', (e) => {
      upd(e);
      this.pointer.down = true;
      this._pDown = true;
      this._anyEdge = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      upd(e);
      this._pMoved = true;
    });
    canvas.addEventListener('pointerup', (e) => {
      upd(e);
      this.pointer.down = false;
      this._pUp = true;
    });
    canvas.addEventListener('pointercancel', () => {
      this.pointer.down = false;
      this._pUp = true;
    });
  }

  // ---------- gamepad ----------
  _readPads() {
    const out = { p1: null, p2: null, menu: null };
    this._padObjs = null;
    this.padCount = 0;
    if (!navigator.getGamepads) return out;
    const list = navigator.getGamepads();
    const pads = [];
    for (let i = 0; i < list.length; i++) if (list[i] && list[i].connected) pads.push(list[i]);
    this.padCount = pads.length;
    if (!pads.length) return out;
    this._padObjs = { p1: pads[0], p2: pads[1] || null };

    const map = this.cfg.gamepad;
    const dz = map.deadzone;
    const read = (pad) => {
      const ax = pad.axes[0] || 0;
      const ay = pad.axes[1] || 0;
      const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
      const s = {
        left: ax < -dz || b(14),
        right: ax > dz || b(15),
        up: ay < -0.6 || b(12),
        down: ay > 0.6 || b(13),
        axisX: Math.abs(ax) > dz ? ax : 0,
      };
      s.jump = b(map.buttons.jump) || s.up;
      s.punch = b(map.buttons.punch);
      s.kick = b(map.buttons.kick);
      s.special = b(map.buttons.special);
      s.block = map.buttons.block.some((i) => b(i));
      s.confirm = b(map.buttons.confirm);
      s.back = b(map.buttons.back);
      s.pause = b(map.buttons.pause);
      return s;
    };

    out.p1 = read(pads[0]);
    if (pads[1]) out.p2 = read(pads[1]);
    const menu = {};
    for (let i = 0; i < pads.length; i++) {
      const s = i === 0 ? out.p1 : i === 1 ? out.p2 : read(pads[i]);
      for (const a of MENU_ACTIONS) menu[a] = menu[a] || !!s[a];
    }
    out.menu = menu;
    return out;
  }

  // ---------- touch ----------
  _touchHeld(g, a) {
    const t = this.touch;
    if (!t) return false;
    if (g === 'p1') {
      switch (a) {
        case 'left': case 'right': case 'up': case 'down': return !!t[a];
        case 'jump': return !!(t.held.jump || t.up);
        default: return !!t.held[a];
      }
    }
    if (g === 'menu' && a === 'pause') return !!t.held.pause;
    return false;
  }

  _touchEdge(g, a) {
    const t = this.touch;
    if (!t) return false;
    if (g === 'p1') return !!t.edge[a];
    if (g === 'menu' && a === 'pause') return !!t.edge.pause;
    return false;
  }

  // ---------- per-step update ----------
  update() {
    const pads = this._readPads();

    for (const g of GROUPS) {
      const actions = g === 'menu' ? MENU_ACTIONS : PLAYER_ACTIONS;
      const km = this.keymap[g];
      const cur = this.cur[g];
      const pr = this.pressedMap[g];
      const rl = this.releasedMap[g];
      const pad = pads[g];

      for (const a of actions) {
        let on = false;
        let edge = false;
        const codes = km[a];
        if (codes) {
          for (const c of codes) {
            if (this.keysDown.has(c)) on = true;
            if (this.keyEdge.has(c)) edge = true;
          }
        }
        if (pad && pad[a]) on = true;
        if (this._touchHeld(g, a)) on = true;
        if (this._touchEdge(g, a)) edge = true;

        const was = cur[a];
        const held = on || edge;
        pr[a] = edge || (on && !was);
        rl[a] = !held && was;
        cur[a] = held;
      }
    }

    // Horizontal axis (analog if a stick/joystick is used, otherwise digital)
    for (const g of ['p1', 'p2']) {
      let analog = pads[g] ? pads[g].axisX : 0;
      if (g === 'p1' && this.touch && Math.abs(this.touch.axisX) > Math.abs(analog)) analog = this.touch.axisX;
      const digital = (this.cur[g].right ? 1 : 0) - (this.cur[g].left ? 1 : 0);
      this.axis[g] = Math.abs(analog) > 0.01 ? analog : digital;
    }

    // Consume one-shot edges
    this.keyEdge.clear();
    if (this.touch) for (const k in this.touch.edge) delete this.touch.edge[k];

    const p = this.pointer;
    p.pressed = this._pDown;
    p.released = this._pUp;
    p.moved = this._pMoved;
    this._pDown = false;
    this._pUp = false;
    this._pMoved = false;

    this.anyPressed = this._anyEdge;
    this._anyEdge = false;
  }
}
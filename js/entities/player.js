// player.js - a Fighter controlled by a unified input group ('p1' now, 'p2' in Duel mode).
// Call sample() EVERY step (even during hit-pause) so button presses are never lost.
// Imports: Fighter. Exports: Player.

import { Fighter } from './fighter.js';

const PRESS_ACTIONS = ['punch', 'kick', 'special', 'jump'];

export class Player extends Fighter {
  constructor(character, sheet, opts = {}) {
    super(character, sheet, opts);
    this.group = opts.group || 'p1';
  }

  sample(input) {
    if (this.state === 'ko') {
      this.intent.moveX = 0;
      this.intent.block = false;
      return;
    }
    const g = this.group;
    for (const a of PRESS_ACTIONS) if (input.pressed(g, a)) this.press(a);
    this.intent.moveX = input.axisX(g);
    this.intent.block = input.down(g, 'block');
  }
}
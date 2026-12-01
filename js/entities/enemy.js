// enemy.js - a wave enemy: a Fighter whose input comes from the AI (systems/ai.js) instead of a player.
// Faces the player at all times (keepFacing), fades out after a KO. Elite enemies get a red aura.
// Imports: Fighter, ai. Exports: Enemy.

import { Fighter } from './fighter.js';
import { initAI, thinkEnemy } from '../systems/ai.js';

export class Enemy extends Fighter {
  // opts: Fighter options + { elite, diff }
  constructor(character, sheet, opts = {}) {
    super(character, sheet, opts);
    this.fadeOnKO = true;
    this.keepFacing = true;
    this.elite = !!opts.elite;
    if (this.elite) this.aura = '#ff4d4d';
    initAI(this, opts.diff);
  }

  // world = { player, tokens }. Call once per step before update().
  think(dt, world) { thinkEnemy(this, dt, world); }
}
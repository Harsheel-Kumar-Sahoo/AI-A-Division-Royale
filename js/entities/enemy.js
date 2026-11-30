// enemy.js - Stage 3: the computer RIVAL for the training room. A Fighter that faces the player and can be
// switched between 'fight' (default: walks up and swings back), 'passive' (stands still) and 'block'
// (holds guard, good for testing guard break). Stage 4 replaces this file with the real wave AI enemies.
// Imports: Fighter, CONFIG, utils. Exports: Rival.

import { Fighter } from './fighter.js';
import { CONFIG } from '../config.js';
import { rand } from '../utils.js';

export class Rival extends Fighter {
  constructor(character, sheet, opts = {}) {
    super(character, sheet, opts);
    this.mode = CONFIG.testArena.defaultMode;
    this.thinkT = 1.2;
    this.fadeOnKO = true;
  }

  setMode(mode) {
    this.mode = mode;
    this.thinkT = 0.8;
  }

  think(dt, target) {
    const it = this.intent;
    const every = CONFIG.testArena.attackEvery;
    it.moveX = 0;
    it.block = false;
    if (this.state === 'ko' || !target) return;

    const dx = target.x - this.x;
    const dist = Math.abs(dx);
    const free = this.state === 'idle' || this.state === 'walk' || this.state === 'block' || this.state === 'jump';
    if (free) this.facing = dx >= 0 ? 1 : -1;

    if (this.mode === 'block') {
      it.block = true;
    } else if (this.mode === 'fight' && target.state !== 'ko') {
      this.thinkT -= dt;
      const dir = dx >= 0 ? 1 : -1;
      if (this.cls.ranged) {
        // ranged rival keeps its distance and throws
        if (this.thinkT <= 0) {
          this.press(dist > 170 ? 'kick' : 'punch');
          this.thinkT = rand(every[0], every[1]);
        }
      } else if (dist > 85) {
        it.moveX = dir * 0.6;
      } else if (this.thinkT <= 0) {
        this.press(Math.random() < 0.6 ? 'punch' : 'kick');
        this.thinkT = rand(every[0], every[1]);
      }
    }
  }
}
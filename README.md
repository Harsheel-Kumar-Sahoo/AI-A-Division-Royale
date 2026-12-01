# AI-A Division Royale

A funny, school-themed 2D fighter for the browser. Your classmates' faces become the fighters.
Vanilla JavaScript (ES modules) + HTML5 Canvas. No frameworks, no build step, no external assets.

**Status:** Stage 4 of 6 (survival waves, enemy AI, pickups, upgrades, high scores). The final README arrives in Stage 6.

## Run locally

ES modules need a web server (opening `index.html` directly will not work):

    python3 -m http.server 8080
    # or: npx serve .

Then open http://localhost:8080 (on a phone, use your computer's LAN address).

## Deploy

Push the folder to a GitHub repo and enable **Settings > Pages** (branch `main`, root).
All paths are relative, so it also works from a sub-path like `username.github.io/repo/`.

## How survival works

- Waves of classmates (never your own fighter) walk in from both sides. Only 3 attack at a time; the rest circle.
- Every 5th wave brings an ELITE classmate (the real boss arrives in Stage 5).
- After each wave pick 1 of 3 upgrades. Defeated enemies sometimes drop health, speed, damage or shield pickups.
- When you fall, the Game Over screen shows your stats and the local top 5.

## Controls

| | Keyboard (P1) |
|---|---|
| Move / jump | A / D, W |
| Punch / kick (throw for Thrower) | J / K |
| Special (when the blue bar is full) | L |
| Block (hold, only protects from the front) | S |
| Game | P / Esc = pause, M = sound, Q = quit (when paused) |

Touch: stick on the left, buttons on the right. Gamepad also works.

## Adding fighters (done by the game owner only)

The roster is fixed in `data/roster.json`. Players cannot edit it in the game.

1. Put the face photo in `data/faces/` (e.g. `aarav.jpg`). Square-ish, face roughly centered, about 500 px, under 300 KB.
2. Add an entry to `data/roster.json`:

       { "name": "Aarav", "face": "aarav.jpg", "className": "bruiser", "color": "#e74c3c", "catchphrase": "Homework? Never heard of it!" }

   - `className`: `bruiser`, `speedster`, `thrower` or `prefect`
   - `color`: outfit colour (hex)
   - Optional crop tuning: `"zoom": 1.4`, `"offsetX": 0`, `"offsetY": -0.3` (offsets from -1 to 1)
   - Optional `"skin": "#f1c27d"` to force the arm colour (otherwise it is sampled from the photo)
   - `"face": null` gives a cartoon placeholder face
3. 2 to 24 fighters. File names are case-sensitive on GitHub Pages.

## Tuning

Every balance number and sprite setting lives in `js/config.js`.
- Wave strength: `waves.enemyHpMul`, `waves.enemyDamageMul`, `waves.hpScale`, `waves.damageScale`.
- Difficulty (dodge / block chance, enemy speed and damage): `ai.difficulty`.
- Drops: `pickups.dropChance`, `pickups.weights`.
Set `debug.hitboxes` to `true` to see hurtboxes (green) and attack hitboxes (red) in the arena.
# AI-A Division Royale

A funny, school-themed 2D fighter for the browser. Your classmates' faces become the fighters.
Vanilla JavaScript (ES modules) + HTML5 Canvas. No frameworks, no build step, no external assets.

**Status:** Stage 5 of 6 (bosses, class specials, per-wave backgrounds). The final README arrives in Stage 6.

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
- The arena changes every 3 waves: classroom, playground, corridor, canteen, rooftop.
- After each wave pick 1 of 3 upgrades. Defeated enemies sometimes drop health, speed, damage or shield pickups.
- **Every 5th wave is a BOSS wave.** A classmate drops in at 1.6x size with their catchphrase, then fights with:
  - **Charge** (red lane on the floor): jump or block it. If the boss hits the wall it stays stunned longer.
  - **Ground slam** (red circle): jump over it.
  - **Projectile barrage**: jump the low shots, block the high ones.
  - The boss has super armor (your hits do not stun it), but enough damage staggers it. Below 40% HP it **enrages**.
  - Beating it heals you, drops pickups and gives 2 upgrade picks.
- When you fall, the Game Over screen shows your stats and the local top 5.

## Class specials (fill the blue bar by hitting and getting hit)

| Class | Special |
|---|---|
| Bruiser | Detention Slam: ground shockwave with flying debris |
| Speedster | Hallway Dash: instant dash that hits everything in its path |
| Thrower | Book Storm: books rain down across a wide area |
| Prefect | Order In Class!: shockwave that shoves enemies away and shields the Prefect |

Specials ignore blocking, but a jump can clear the ground-level ones.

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
   - `catchphrase`: shown when this classmate becomes a boss
   - Optional crop tuning: `"zoom": 1.4`, `"offsetX": 0`, `"offsetY": -0.3` (offsets from -1 to 1)
   - Optional `"skin": "#f1c27d"` to force the arm colour (otherwise it is sampled from the photo)
   - `"face": null` gives a cartoon placeholder face
3. 2 to 24 fighters. File names are case-sensitive on GitHub Pages.

## Choosing the boss

By default the boss is a random classmate each time (never the same twice in a row). To always fight one specific
classmate, save these settings (the Settings screen for this arrives in Stage 6): `bossMode: "specific"` and
`bossId` set to that fighter's id (the lower-case name, e.g. `"aarav"`).

## Tuning

Every balance number and sprite setting lives in `js/config.js`.
- Boss strength: `boss.hpMultiplier`, `boss.damageMul`, `boss.staggerFrac`, `boss.cooldown`, and each pattern under `boss.charge / slam / barrage`.
- Wave strength: `waves.enemyHpMul`, `waves.enemyDamageMul`, `waves.hpScale`, `waves.damageScale`.
- Specials: `classes.<class>.special`.
- Difficulty (dodge / block chance, enemy speed and damage): `ai.difficulty`.
- Drops: `pickups.dropChance`, `pickups.weights`.
Set `debug.hitboxes` to `true` to see hurtboxes (green) and attack hitboxes (red) in the arena.
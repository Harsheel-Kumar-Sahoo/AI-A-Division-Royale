# AI-A Division Royale

A funny, school-themed 2D fighter for the browser. Your classmates' faces become the fighters.
Vanilla JavaScript (ES modules) + HTML5 Canvas. No frameworks, no build step, no external assets.

**Status:** Stage 3 of 6 (combat core + training room). The final README arrives in Stage 6.

## Run locally

ES modules need a web server (opening `index.html` directly will not work):

    python3 -m http.server 8080
    # or: npx serve .

Then open http://localhost:8080 (on a phone, use your computer's LAN address).

## Deploy

Push the folder to a GitHub repo and enable **Settings > Pages** (branch `main`, root).
All paths are relative, so it also works from a sub-path like `username.github.io/repo/`.

## Controls

| | Keyboard (P1) |
|---|---|
| Move / jump | A / D, W |
| Punch / kick (throw for Thrower) | J / K |
| Special (when the blue bar is full) | L |
| Block (hold, only protects from the front) | S |
| Training room | T = change rival mode (Fights back / Passive / Blocking), P / Esc = pause, M = sound, Q = quit (when paused) |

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
The training-room rival (`testArena`) starts in `fight` mode; change `defaultMode`, `rivalHpMul` or `rivalDamageMul` there.
Set `debug.hitboxes` to `true` to see hurtboxes (green) and attack hitboxes (red) in the arena.
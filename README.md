# AI-A Division Royale

A funny, school-themed 2D fighter for the browser. Your classmates' faces become the fighters.
Vanilla JavaScript (ES modules) + HTML5 Canvas. No frameworks, no build step, no external assets,
no network requests. Runs from any static host (GitHub Pages) or a local static server.

## Run locally

ES modules need a web server (opening `index.html` directly will not work):

    python3 -m http.server 8080
    # or: npx serve .

Then open http://localhost:8080 (on a phone, use your computer's LAN address).

## Deploy (GitHub Pages)

Push the folder to a GitHub repo and enable **Settings > Pages** (branch `main`, root).
All paths are relative, so it also works from a sub-path like `username.github.io/repo/`.
After an update, hard-refresh (Ctrl+Shift+R) so the browser drops cached scripts.

## Game modes

- **Play Survival:** endless waves of classmates. Only 3 attack at a time. After each wave pick 1 of 3 upgrades.
  The arena changes every 3 waves. **Every 5th wave is a BOSS** (random classmate, or the one chosen in Settings):
  charge (jump or block the red lane), ground slam (jump the red circle) and a projectile barrage (jump the low shots,
  block the high ones), with super armor, staggers, and a rage phase below 40% HP.
- **Play Duel:** local 2-player, best of 3 rounds, 60 s per round, a different arena each round. Player 1 chooses,
  then Player 2 (or the opponent). On the select screen switch **Player 2 between Human and Computer**
  (the Computer is the default on touch devices). Draws give both a point; a tied match goes to sudden death.
- **Meet the Fighters:** browse the roster and watch every animation.
- **Settings:** sound, music, difficulty (Easy / Normal / Hard), boss picker (random or one specific classmate),
  clear high scores.

## Controls

| | Player 1 | Player 2 (Duel) |
|---|---|---|
| Move | A / D | Left / Right |
| Jump | W | Up |
| Punch | J | 1 |
| Kick (throw for Thrower) | K | 2 |
| Special (blue bar full) | L | 3 |
| Block (hold, protects from the front) | S | Down |

- Pause: **P** or **Esc**. Sound: **M**. Quit (when paused): **Q**.
- **Touch:** stick on the left, buttons on the right (Player 1 only; play Duel against the Computer on a phone).
- **Gamepad:** pad 1 drives Player 1, pad 2 drives Player 2. Stick / D-pad move, A jump, X punch, Y kick, B special,
  bumpers block, Start pause. Menus work with the pad too. Pads that support it rumble when you get hit.

## Class specials

| Class | Special |
|---|---|
| Bruiser | Detention Slam: ground shockwave with flying debris |
| Speedster | Hallway Dash: instant dash that hits everything in its path |
| Thrower | Book Storm: books rain down across a wide area |
| Prefect | Order In Class!: shockwave that shoves enemies away and shields the Prefect |

Specials ignore blocking, but a jump can clear the ground-level ones.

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

## Tuning

Every balance number and sprite setting lives in `js/config.js`:

- Classes: `classes.<class>` (HP, speed, damage, defense, special).
- Waves: `waves.enemyHpMul`, `waves.enemyDamageMul`, `waves.hpScale`, `waves.damageScale`.
- Bosses: `boss.hpMultiplier`, `boss.damageMul`, `boss.staggerFrac`, `boss.cooldown`, and each pattern.
- Difficulty (dodge / block chance, enemy speed and damage): `ai.difficulty`.
- Duel: `duel.rounds`, `duel.roundTime`.
- Volumes: `audio.master`, `audio.sfx`, `audio.music`.
- Drops: `pickups.dropChance`, `pickups.weights`.
- Set `debug.hitboxes` to `true` to see hurtboxes (green) and attack hitboxes (red).

## Troubleshooting

- **Blank page / "run from a web server":** use a local server, not a double-click on `index.html`.
- **A face does not show:** check the file name and capitalisation in `data/roster.json`; the browser console says which file failed.
- **No sound:** browsers only allow audio after the first tap or key press. Check Sound and Music in Settings.
- **Stuttering on a phone:** lower `sprite.sheetScale` or `pools.particles` in `js/config.js`.

## Project structure

    index.html          page shell (canvas, touch layer, rotate overlay)
    css/                layout, screens, touch controls
    data/               roster.json + faces/
    js/main.js          boot, game loop, music picker
    js/config.js        every balance number
    js/core/            input, audio (sfx + chiptune), camera, renderer, roster, scene manager, storage
    js/entities/        fighter, player, enemy, boss, projectile, pickup, particle
    js/systems/         combat, ai, waves, backgrounds, sprite factory / animator / drawing
    js/scenes/          menu, select, game (survival), duel, pause, settings, upgrade, game over
    js/ui/              hud, touch controls, rotate overlay, icons
# AI-A-Division-Royale

A funny, school-themed 2D fighter for the browser. Your friends' faces become the fighters.
Vanilla JavaScript (ES modules) + HTML5 Canvas. No frameworks, no build step, no external assets.

**Status:** Stage 1 of 6 (project skeleton and menu). The final README arrives in Stage 6.

## Run locally

ES modules need a web server (opening `index.html` directly will not work):

    python3 -m http.server 8080
    # or: npx serve .

Then open http://localhost:8080 (on a phone, use your computer's LAN address).

## Deploy

Push the folder to a GitHub repo and enable **Settings > Pages** (branch `main`, root).
All paths are relative, so it also works from a sub-path like `username.github.io/repo/`.

## Tuning

Every balance number lives in `js/config.js`.
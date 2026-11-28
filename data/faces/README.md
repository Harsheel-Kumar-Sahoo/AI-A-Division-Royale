# Face photos

Put the face photos here (jpg, png or webp), then reference the file name in `data/roster.json`:

    { "name": "Temp", "face": "Temp.jpg", "className": "bruiser", "color": "#e74c3c", "catchphrase": "..." }

Tips:
- File names are case-sensitive on GitHub Pages (`Temp.JPG` is not `Temp.jpg`).
- Use a clear, front-facing photo with the face roughly centered. Square-ish crops work best.
- Resize to about 500x500 px (under 300 KB) so the game loads fast on phones.
- If the crop is off, tune it in roster.json: "zoom": 1.4, "offsetX": 0, "offsetY": -0.3
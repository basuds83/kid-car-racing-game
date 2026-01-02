# Kid Car Racer (HTML/CSS/JS)

A simple, kid-friendly car racing game you can run locally or host on GitHub Pages.

## Features
- Choose car color
- Start / Pause / Reset
- Keyboard controls + optional touch buttons
- Obstacles (cones + oil slicks) and star pickups
- Score + Best score (saved in browser localStorage)
- Difficulty selector (Easy / Normal / Hard)
- Sound toggle

## Run locally
Just open `index.html` in a browser.

For a simple local web server (recommended):
- **Python 3**:
  - Windows: `py -m http.server 8000`
  - Mac/Linux: `python3 -m http.server 8000`
Then open: `http://localhost:8000`

## Host on GitHub Pages
1. Create a new repo (or use an existing one).
2. Upload these files to the repo root:
   - `index.html`
   - `style.css`
   - `script.js`
3. In GitHub: **Settings → Pages**
   - Source: *Deploy from a branch*
   - Branch: `main` (root)
4. Wait for the Pages URL to appear.

## Controls
- Steer: Left/Right arrows (or A/D)
- Gas: Up arrow (or W)
- Brake: Down arrow (or S)
- Pause/Resume: Space
- Boost: B (cooldown)
- Mute: M

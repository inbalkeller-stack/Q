# Q — Orchestra player display

iPad prototype of the musician's view (Figma frame "new player display", 834 × 1194).

- **Tap the score** to play / pause the recording; the score video and bar counter run in sync
- **Library** (top-left): opens the library drawer
- **Close bar** (black strip under it): hides the top bar for a full-screen score; tap ▾ to bring it back
- **Pencil** (top-right): annotation mode — draw on the score with Apple Pencil or a finger; pen / erase / clear. Notes are saved on the device.

Static site, no build step. Served with GitHub Pages from `main`.

Media in `assets/`: `score.mp4` (score with position dots + audio), `counter.mp4` (bar counter, synced, muted). Icons are stand-ins until exported from Figma.

## Updating the site

Before every commit run `python3 tools/stamp.py`. It adds a content fingerprint (`?v=…`) to every file link and
writes `version.json`, so iPads pick up changes right away instead of showing Safari's saved copy.

The notes (`assets/score-still.webp`), the font and the sticker drawings are built into `index.html` by the same script, so the
score shows even on a network that blocks separate files. If the score changes, export a new `score-still.webp` too.

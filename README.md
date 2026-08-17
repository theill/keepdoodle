# Keepdoodle

A cozy browser-based architecture doodler. Drag walls, plant towers and cottages, invite sheep, and watch the meadow shift from noon to night.

Inspired by a wish from [@JonDevX](https://x.com/JonDevX) on X for a Tiny Glade-like creation tool. Original name and art — not affiliated with Tiny Glade.

## Run

No build step. From this folder:

```bash
python3 -m http.server 8765
```

Then open [http://localhost:8765](http://localhost:8765).

Three.js r160 is loaded from jsDelivr. An internet connection is needed the first time the page loads.

## Controls

- **Orbit** — left-drag (except while the Wall tool is drawing)
- **Zoom** — scroll
- **Pan** — right-drag or middle-drag
- **Tools** — `1`–`7`, or the toolbar
- **Deselect** — `Esc`
- **Undo** — `Z` or `Ctrl`/`Cmd`+`Z`

Walls snap to a 1-unit grid as you drag. Towers can sit on existing walls. A hamlet is scattered on first load so the meadow is never empty.

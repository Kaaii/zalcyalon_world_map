# Zalcyalon — 3D world map

An interactive 3D relief map of Zalcyalon, a flat world for a D&D campaign. It's a static site: open `index.html` from any web host, GitHub Pages included.

**Live:** https://kaaii.github.io/zalcyalon_world_map/

## Using the map

| Action | Mouse / touch | Keyboard |
|---|---|---|
| Pan | Left-drag, one finger | W A S D (Shift = faster), arrow keys |
| Turn | — | Q / E |
| Tilt | Right-drag, two fingers | — |
| Zoom | Scroll, pinch | — |
| Kingdom details | Click or tap a kingdom | Esc closes |
| Find a kingdom or place | Search box (top left) | Enter jumps to it |
| Measure travel | Ruler button, then click points | Esc stops |

The **Map layers** panel toggles names and crests (floating, original art or hidden), borders, buildings, forests, clouds and moving water, and has sliders for relief height and time of day.

Per-kingdom notes are saved in each visitor's own browser only.

## Files

| File | What it holds |
|---|---|
| `index.html`, `app.js` | The viewer (three.js 0.160 and Google Fonts load from CDNs) |
| `terrain.jpg` | Painted terrain, with building icons removed (they're drawn separately) |
| `height.png` | Elevation, 16-bit packed into the red and green channels |
| `regions.png` | Kingdom id for each pixel, used for hover and selection |
| `borders.webp` | Border glow and map lettering, without kingdom names |
| `original.webp` | The original label layer (the "Original" names mode) |
| `shields.webp`, `kingdoms.json` | Crest atlas, plus each kingdom's position, area, terrain mix and neighbours |
| `places.json` | Town and landmark names with positions |
| `buildings.webp`, `buildings.json` | Building icons cut from the full-resolution map, plus their positions |
| `trees.png` | Forest tree records packed as bytes in a PNG |

## Rebuilding the assets

The scripts in `pipeline/` regenerate the data files from the three source maps. The sources are too large for the repo; to rebuild, put them in `pipeline/source/` as `World_Map.png` (terrain only), `World_Map_and_borders.png` and `Borders_and_Symbols.jpg`. They need Python 3 with `opencv-python`, `numpy`, `scipy` and `pillow`. Run them in number order from `pipeline/`. Some steps (`s10`–`s15`) involved choosing building icons by eye, so their pick lists are hard-coded.

## Testing locally

Browsers block the data files when `index.html` is opened straight from disk. Serve the folder instead:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

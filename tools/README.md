# Tools

Python scripts that make the art the site loads, the recorder that makes the previews, and Node scripts that check and
stage the site. None of them run on the site. Each one resolves its paths from the repo root (`paths.py`), so it runs
from any folder, and its docstring says what it reads and writes.

```bash
python3 -m venv .venv && .venv/bin/pip install -r tools/requirements.txt
.venv/bin/python tools/optimize_assets.py
```

## How the art flows

```
art/source/    the painting and hand-made inputs      (never written by a tool)
    │  build_*.py
    ▼
art/masters/   lossless PNG plates, masks and sprites
    │  optimize_assets.py
    ▼
assets/        the WebP files and JSON the site loads
```

| Script                    | Reads                                                          | Writes to `art/masters/`                                                  | Needs        |
| ------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------ |
| `build_sunset_layers.py`  | `scene.png`, `layer0.png`, `layer3.png`                        | `layer0-dynamic.png`, `layer3-clean.png`                                  | numpy, scipy |
| `build_boat_layers.py`    | `layer3-painted.png`, `boat.png`, `boatpatch.png`, `mask3.png` | `layer3.png`, `boat-layers.png`, `mask3.png`, `layer3-clean.png`          | numpy, scipy |
| `build_mountain_layer.py` | `layer1-painted.png`                                           | `layer1.png` (the chimney smoke painted out), `smoke.png`, `sprites.json` | numpy, scipy |
| `build_night_maps.py`     | `scene.png`, `layer0-dynamic.png`                              | `lights.png`, `sky-open.png`                                              | numpy, scipy |
| `build_boatman.py`        | (drawn in code)                                                | `boatman.png`                                                             | numpy        |
| `build_flower_mask.py`    | (drawn in code)                                                | `flower-mask.png`                                                         |              |

Run them in that order after changing a source, then `optimize_assets.py`. It writes `assets/`: colour plates as
lossy WebP with exact alpha, and data maps and sprites as lossless WebP, each checked pixel for pixel against its
master. It also packs the seven birds into one atlas and writes the poster.

All scripts need Pillow.

## One-time origin scripts

These cut the original painting into the parts the scene animates. Their output was then refined by hand, so they
write to `build/origin/` (git-ignored) and never over `art/`. They are kept to show how the scene was made.

1. `build_sprites.py`: lifts the birds and the flag out of the sky and paints the sky back.
2. `segment_layers.py`: splits the clean painting into seven depth layers.
3. `export_layers.py`: cuts the layer plates and their wind and water masks.

They need numpy, scipy and OpenCV (`opencv-python-headless`).

## Previews

`record_previews.py` records the README GIFs (`docs/media/`) and the share image (`assets/share.jpg`) from the live
scene. Each preview's view, timing and encoding is defined in `previews/previews.js`.

```bash
python3 tools/record_previews.py                # all of them
python3 tools/record_previews.py the-way-home   # just one
```

It serves the site on `127.0.0.1:8770` and opens it in your browser. Only the page it serves gets these additions:

- a seeded `Math.random`, so each recording is repeatable;
- a pixel ratio of 1;
- `previews/recorder.js`, which drives the scene through its `?debug` hooks and posts each frame back.

Keep the tab in front until it says it is done. GIFs are encoded with ffmpeg (5.1 or later).

## Checks and deploy

Node scripts that use only Node's built-in modules. `npm run check` runs the two checks after lint, the format check
and the tests; CI runs the same on every push.

- `check_assets.mjs`: every asset the site or a README names exists, every file in `assets/` is used, and a first
  visit stays under 2 MB.
- `check_links.mjs`: imports resolve, every module in `js/` is reached from `main.js`, `index.html`'s links exist
  and its preload list matches the module graph, and Markdown links resolve.
- `stage_site.mjs` (`npm run stage`): copies the served files to `_site/` for GitHub Pages, under a folder named by
  a hash of their contents, so a new deploy never mixes with files cached from the last one.
- `site.mjs`: what the site is (the served files), shared by the three.

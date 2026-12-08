# Phase 1: Lighter, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut the first load from about 10 MB to under 2 MB with no visible change to the scene.

**Architecture:**

- The lossless PNG masters move to `art/`, and one script, `tools/optimize_assets.py`, writes the WebP files the site ships to `assets/`.
- The renderer loads the same textures under new names. The seven bird sprites become one atlas.
- A seeded before/after render of fixed moments proves nothing changed.

**Tech Stack:** Pillow 13 (WebP encoder), Three.js r128 (unchanged), vanilla ES modules, Python 3.14.

**Spec:** `docs/design/2026-12-08-optimize-and-organize.md` (sections "Lighter" and the art/ part of "Organized").

## Global Constraints

- No visible change in the scene at any hour, at full view or zoomed in.
- Colour plates: lossy WebP, quality 90, `exact=True` (RGB under transparent pixels kept), alpha lossless.
- Data images (`mask0/2/3/4/6`, `flower-mask`, `sky-open`, `lights`) and pixel sprites (`boatman`, `flag`, birds): lossless WebP, pixel-identical to their masters.
- The poster (`assets/poster.webp`, from `art/source/scene.png`) is about 250 KB and is also the no-WebGL fallback.
- Target: under 2 MB transferred on first load.
- No commits (the owner commits). Each phase ends with suggested commit messages.
- Downloads are limited to what the owner approved: Three.js r128, ESLint and Prettier. None are needed in this phase.

## Review Focus

1. **No-WebGL fallback.** With `window.THREE` missing, the poster (now WebP) must show and the poems must still open. Pinned in Task 5, step 3.
2. **Data maps must be exact.** `mask3` and `sky-open` are read with `getImageData` (water hit-testing, open sky). Any change moves ripples and stars. Pinned by the lossless round-trip assertion in Task 2.
3. **Fringes at plate edges.** Lossy alpha plates over the sky (cottage roof, foreground oak, island) could gain halos. Pinned by the zoomed cottage and oak stills in Task 5.
4. **Bird atlas bleeding.** Linear filtering could pull a neighbour's pixels into a wing edge. Pinned by the 2 px gutter assertion in Task 2 and the zoomed bird still in Task 5.
5. **Stale references.** No `assets/*.png` path may remain in code, HTML, CSS, the README or the tools. Pinned by the grep in Task 4, step 4.

---

### Task 1: Baseline renders (before any change)

**Files:**

- Scratch only (not in the repo): `$SCRATCH/scripts/capserve.py` (add a seeded `Math.random` injection), `$SCRATCH/verify/before/*.png`.

**Interfaces:**

- Produces: 21 stills named `<moment>-<view>.png` at 1120×630, plus a seeded harness reused by Task 5.
  - Moments: `golden 0.02`, `sunset 0.15`, `dusk 0.30`, `night 0.50`, `dawn 0.80`, `day 0.93`.
  - Views:
    - `full {836,470.5,1}`
    - `pier {1170,718,2.26}`
    - `cottage {300,470,2.2}`
    - `birds {1000,170,3}` (golden only)
    - `oak {235,165,2.4}` (golden and night)

- [x] **Step 1:** Make the capture server inject a classic `<script>` at the top of `<head>` that replaces `Math.random` with a seeded mulberry32 (seed `20261208`).
- [x] **Step 2:** For each still, reload the page, warm up 8 s of natural play ending at the moment, set the view and parallax 0, and capture the canvas.
- [x] **Step 3:** Capture the same still twice. Expected: pixel-identical (proves the harness is deterministic).

### Task 2: Masters in art/, and the optimizer

**Files:**

- Create:
  - `tools/paths.py` (`ROOT`, `SOURCE = ROOT/'art/source'`, `MASTERS = ROOT/'art/masters'`, `ASSETS = ROOT/'assets'`)
  - `tools/optimize_assets.py`
- Move to `art/source/`:
  - `assets/scene.png`, `assets/layer0.png` and `assets/boat.png`
  - `tools/scene_clean.png`, `tools/layer3-painted.png` and `tools/boatpatch.png`
- Move to `art/masters/`: every other `assets/*.png`, plus `assets/layers.json` and `assets/sprites.json`.
- Modify (paths only, from `tools/paths.py`): `tools/build_boatman.py`, `tools/build_flower_mask.py`, `tools/build_boat_layers.py`, `tools/build_night_maps.py`, `tools/build_sunset_layers.py`. Sources come from `SOURCE`, and outputs go to `MASTERS`.

**Interfaces:**

- Produces `assets/`:
  - `layer0-dynamic.webp`, `layer1.webp` … `layer6.webp`, `layer3-clean.webp`, `boat-layers.webp`
  - `mask0/2/3/4/6.webp`, `flower-mask.webp`, `sky-open.webp`, `lights.webp`
  - `boatman.webp`, `flag.webp`, `birds.webp`, `poster.webp`
  - `layers.json` (copied), and `sprites.json` (copied, plus `"birdAtlas": [[ax, ay], …]`, the top-left of each bird in `birds.webp`, in the same order as `birds`)
- `optimize_assets.main() -> None` prints one row per file (master size, shipped size) and the total.

- [x] **Step 1:** Move the files (plain `mv`, nothing staged). Point the five tools at `paths.py`.
- [x] **Step 2:** Rerun `tools/build_boatman.py`. Expected: `art/masters/boatman.png` is pixel-identical to the moved master (proves the tool paths are connected).
- [x] **Step 3:** Write `optimize_assets.py`:
  - one table of `(name, kind)` with kind `plate`, `data` or `sprite`;
  - the bird atlas: one row, each bird at y = 2, x advancing by width + 2, with a 2 px transparent gutter all round;
  - a poster at quality 82.
  - For every lossless output, decode it again and `assert` it is pixel-equal to its master (RGBA, or L compared on R).
  - Assert that the atlas gutters are fully transparent.
- [x] **Step 4:** Run it. Expected: all assertions pass, the shipped total is under 1.5 MB, and `assets/` holds only `.webp` and `.json`.

### Task 3: Renderer and page load the new files

**Files:**

- Modify `js/scene.js`:
  - the URL set and `layerFile`: `.webp`;
  - `birds.webp` plus `spr.birdAtlas`;
  - the wing UVs map into the bird's atlas rect: `u = (ax + x·w) / AW` and `v = 1 − (ay + (1 − y)·h) / AH`.
- Modify `index.html`:
  - the poster `src="assets/poster.webp"` with `fetchpriority="high"`;
  - `<link rel="modulepreload">` for every module in `js/`.

**Interfaces:**

- Consumes: the file names and `birdAtlas` from Task 2.

- [x] **Step 1:** Make the edits.
- [x] **Step 2:** Load `?debug=1`. Expected:
  - no console errors;
  - the intro counts 20 files ("20 / 20");
  - the resource timing shows no `.png` requests.

### Task 4: References and docs

**Files:**

- Modify `README.md`:
  - "Files", the assets list: WebP, the bird atlas, the poster, `art/` and `tools/optimize_assets.py`;
  - "How it is made": `art/source/scene.png`.

- [x] **Step 1:** Update the README.
- [x] **Step 2:** Update the tool docstrings that name `assets/*.png` outputs.
- [x] **Step 3:** Run `grep -rn "assets/[a-z0-9-]*\.png" --include=*.{js,html,css,md,py} .` Expected: no matches.
- [x] **Step 4:** Run `grep -rn "bird[0-6]\.png" js index.html`. Expected: no matches.

### Task 5: After renders, comparison, load budget

- [x] **Step 1:** Rerun Task 1's harness into `verify/after/`.
- [x] **Step 2:** For each still, compute PSNR, make a before|after|×8 difference sheet, and review it at 1× and at a 3× crop.
  - Expected: no visible difference.
  - Any still under 38 dB gets a closer look, and the responsible plate is raised to quality 95.
- [x] **Step 3:** Inject `<script>window.THREE = undefined</script>` before `main.js`. Expected: the poster shows, and clicking "The Oak" opens its poem.
- [x] **Step 4:** Sum the transfer size of every resource on a cold load. Expected: under 2 MB.
- [x] **Step 5:** Run `node check4.mjs` (the timeline check). Expected: the same output as before.
- [x] **Step 6:** Write the phase summary with suggested commit messages.

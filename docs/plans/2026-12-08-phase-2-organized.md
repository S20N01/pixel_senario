# Phase 2: Organized, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every file one clear purpose and place, with nothing broken, duplicated or tied to one machine, and with no change to what the site renders.

**Architecture:**

- The JS modules move into folders by responsibility: `core/`, `world/`, `render/`, `ui/` and `audio/`. `main.js` stays at the top as the orchestrator.
- Shared helpers live once in `core/math.js`. Three.js is vendored and reached only through `core/three.js`.
- Every tool resolves its paths from the repo root. The three one-time origin scripts become readable and write to a scratch folder, never over `art/`.
- A preview recorder (a local server, an injected recorder and the timelines) replaces `make_preview.py`. It records the README GIFs and the share image.

**Tech Stack:** vanilla ES modules, Three.js r128 (vendored, unchanged), Python 3.9+ with Pillow/numpy (scipy and OpenCV for some art tools), ffmpeg.

**Spec:** `docs/design/2026-12-08-optimize-and-organize.md` (section "Organized"; phase 2 of "Phases").

## Global Constraints

- The scene must render pixel-identical to phase 1: same Three.js build, same maths, and the same order of random draws.
- No framework, no bundler, no build step. The site runs as written from `python3 -m http.server`.
- `?debug`, `?still`, `?phase`, `?t` and `?story`, reduced motion, the phone portrait flow and the no-WebGL fallback keep working.
- No commits (the owner commits). Downloads are limited to what the owner approved: Three.js r128 from cdnjs in this phase.
- The live site is `https://s20n01.github.io/pixel_senario/`.

## Review Focus

1. **Random draw order.** Moving `rnd` into `core/math.js` or changing module load order must not reorder `Math.random` calls. Pinned by the pixel-identical stills in Task 5.
2. **No-WebGL fallback.** `core/three.js` must report a missing Three.js the same way, so the poster and poems still work. Pinned by the `?nothree=1` test in Task 5.
3. **Origin scripts.** They can't be run here (no scipy or OpenCV), so a rewrite could silently change their maths. Pinned by a stub-based differential test in Task 3: the old and new versions must write identical files.
4. **Recorder fidelity.** The recorder must reproduce the GIFs' settings: size, frame count, frame durations and palette size. Pinned by comparing its output with `docs/media/*.gif` in Task 3.
5. **Stale paths.** No reference to an old module path, `make_preview.py`, `/home/claude` or a cwd-relative input may remain. Pinned by the greps in Task 5.

---

### Task 1: Vendor Three.js and add the core modules

**Files:**

- Create:
  - `vendor/three/three.min.js` (r128, from cdnjs)
  - `vendor/three/LICENSE` (MIT, as in the file's header)
  - `js/core/three.js`: `export const THREE = window.THREE;` The only reader of the global.
  - `js/core/math.js`: `clamp`, `lerp`, `smoothstep`, `mix3`, `rnd`, `rint`, with the exact formulas in use today.
- Modify `index.html`: load `vendor/three/three.min.js` instead of the CDN.

- [x] **Step 1:** Download, then check that the header says r128 and that the file matches what the page loaded before (byte size, `REVISION === '128'`).
- [x] **Step 2:** Write the two core modules.

### Task 2: Folders and shared helpers

**Files:** move with plain `mv` (nothing staged):

- `js/view.js` → `js/core/view.js`
- `js/daycycle.js`, `schedule.js`, `boatpath.js`, `stories.js` → `js/world/`
- `js/scene.js`, `shaders.js`, `life.js` → `js/render/`
- `js/ui.js` → `js/ui/ui.js`
- `js/audio.js` → `js/audio/audio.js`

**Interfaces:**

- `core/math.js` replaces the local copies in `audio`, `boatpath`, `daycycle`, `life`, `main` and `scene`. `daycycle.js` stops exporting helpers.
- `ss(` and audio's `smooth(` become `smoothstep(`.
- `render/scene.js` and `render/life.js` import `THREE` from `core/three.js`. `life` no longer receives it through `ctx`.

- [x] **Step 1:** Move the files, fix every import, and replace the helpers.
- [x] **Step 2:** Update the `modulepreload` list in `index.html` (one link per module, matching `js/`).
- [x] **Step 3:** `node` imports every module that doesn't touch the DOM (`core/math`, `core/view`, `world/*`). Expected: no errors.

### Task 3: Tools

**Files:**

- Modify:
  - `tools/paths.py`: add `ORIGIN = ROOT / "build" / "origin"` (git-ignored scratch output).
  - `tools/build_flower_mask.py`: a docstring with its input and output.
- Rewrite as readable, documented scripts with the same maths:
  - `tools/build_sprites.py`: `art/source/scene.png` → `ORIGIN`: `scene_clean.png`, `bird0-6.png`, `flag.png`, `sprites.json`.
  - `tools/segment_layers.py`: `art/source/scene_clean.png` → `ORIGIN/labels.npy` and `ORIGIN/overlay.png`.
  - `tools/export_layers.py`: `art/source/scene_clean.png`, `art/source/boatpatch.png` and `ORIGIN/labels.npy` → `ORIGIN`: `layer0-6.png`, `mask*.png`, `layers.json`.
- Delete `tools/make_preview.py`.
- Create:
  - `tools/record_previews.py`: serves the site with a seeded `Math.random`, an injected recorder, a fixed canvas size and a pixel ratio of 1; receives PNG frames; encodes with ffmpeg; writes to `docs/media/` or `assets/`.
  - `tools/previews/recorder.js`: runs one preview in the page and posts its frames and settings.
  - `tools/previews/previews.js`: the timelines for `lantern-cove`, `the-way-home` and `share-card`, with the settings the current GIFs were made with.
  - `tools/requirements.txt`, `tools/README.md`.

- [x] **Step 1:** Rewrite the origin scripts.
- [x] **Step 2:** Differential test (scratch). Run the old and new versions with the same deterministic numpy stand-ins for `cv2` and `scipy.ndimage`. Expected: identical output files.
- [x] **Step 3:** Write the recorder.
- [x] **Step 4:** Record both GIFs to a scratch folder. Expected:
  - the same size, frame count and frame durations as `docs/media/*.gif`;
  - side-by-side sheets look the same, apart from where random things like fireflies land.
- [x] **Step 5:** Syntax-check every Python tool. Run the Pillow/numpy ones (`build_boatman.py`, `build_flower_mask.py`, `optimize_assets.py`). Expected: their outputs are identical to the committed files.

### Task 4: Housekeeping and the share image

**Files:**

- Create `.gitignore` (`node_modules/`, `__pycache__/`, `.venv/`, `build/`, OS files) and `.editorconfig` (UTF-8, LF, final newline; 2 spaces, or 4 for Python; 120 columns).
- Create `assets/share.jpg`: a 1200×630 golden-hour frame, written by `record_previews.py share-card`.
- Modify `index.html`:
  - remove `claude:viewport-fit-sides`;
  - add a description, a canonical link, `theme-color`, Open Graph and Twitter card tags (absolute URLs on the live site), and a `<noscript>` note.
- Modify `README.md`: the Files section names the new layout and the recorder. The full rewrite is phase 4.

- [x] **Step 1:** Make the edits and record the share image.
- [x] **Step 2:** Every local `src`/`href` in `index.html` exists, and the share image is 1200×630.

### Task 5: Verification

- [x] **Step 1:** Render the 21 stills (the phase 1 harness). Expected: pixel-identical to phase 1.
- [x] **Step 2:** `?nothree=1`: the poster shows and The Oak opens its poem. No console errors.
- [x] **Step 3:** Boot with `?debug=1`. Expected: no console errors and 20 / 20 files.
- [x] **Step 4:** The timeline check, with the new import paths. Expected: the same output as phase 1.
- [x] **Step 5:** Grep for stale paths. Expected: no matches for any of these:
  - `js/(view|daycycle|schedule|boatpath|stories|scene|shaders|life|ui|audio)\.js` outside the new folders;
  - `make_preview`, `/home/claude`, `cdnjs`;
  - a cwd-relative `open('...png')` in tools.
- [x] **Step 6:** Write the phase summary with suggested commit messages.

# Lantern Cove: lighter, organized, production-grade

Status: draft for approval · 2026-12-08

## Why

Lantern Cove will be shown two ways: as a **live link** people open, and as a **public GitHub repo** people read. The site has to impress in the first seconds, which makes people curious enough to open the code. The code then has to read like the work of a senior engineer. This is a starting point: the project will grow, so the structure must give new scenes, characters and features an obvious place to go.

## Goals

1. **Fast first impression.** The first load drops from about 10 MB to under 2 MB. A sharp poster shows almost at once, and the living scene follows.
2. **Looks exactly the same.** No visible change to the painting, light, motion or sound.
3. **Organized.** Every file has one clear purpose and place. Served files, source art and build tools are separated. Nothing in the repo is unused, broken or tied to one machine.
4. **Connected.** Every reference (imports, asset paths, README links, tool inputs and outputs) points to something real. An automated check proves it.
5. **Visible quality bar.** Lint, formatting, tests and asset checks run on every push in GitHub Actions. The live site deploys from `main` to GitHub Pages.
6. **Built to grow.** Shared helpers live in one place. Folders are grouped by responsibility. Three.js is reached through one module, so a later upgrade or bundler is a small change.

## Non-goals

- No framework and no bundler (Option A, chosen 2026-12-08). The site stays plain files that run as written.
- No Three.js upgrade. r128 stays: newer versions change colour management and would shift the scene's look. Upgrading is a separate, later task.
- No redesign of the scene, the interface, the poems or the boatman's behaviour.

## Anti-goals (failure even if everything "works")

- Any visible difference in the scene, at any hour, at full view or zoomed in.
- Tools that only run on one machine or from one folder.
- A wall of config that makes the project look heavier than it is.
- Breaking the no-WebGL fallback, reduced-motion mode, the phone portrait flow or the `?debug` URL parameters.

## Constraints

- Hosting: GitHub Pages (static). Repo: `S20N01/pixel_senario`, branch `main`.
- Local serving stays `python3 -m http.server`; there is no build step.
- Tools: Node 26 and npm are available for the dev tooling. Python 3.14 is available, but pip is not, so the Python tools document their requirements for a virtualenv. ffmpeg is available.
- **Owner's decisions (2026-12-08):**
  - **No commits.** Every change stays uncommitted; the owner commits and pushes. The CI and Pages workflows take effect once the owner pushes them.
  - **Downloads approved:** Three.js r128 from cdnjs (to vendor), and ESLint and Prettier with their npm dependencies (dev-only, in `node_modules`, never committed).
  - **Repo name stays `pixel_senario`.** The live site will be `https://s20n01.github.io/pixel_senario/`.
  - **Git history stays as it is.** No rewrite, no force-push.

## Approaches considered

|     | Approach                                                                                                                | Trade-off                                                                                                                                                                     | Decision                                           |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| A   | **No build step.** Optimize the assets, reorganize the code, add dev-only tooling (lint, format, tests, checks) and CI. | Keeps the code exactly as it runs. "Hand-written, no bundler" is part of the project's story. Minifying the JS would save little (about 150 KB of JS against 7 MB of images). | **Chosen**                                         |
| B   | Vite build plus the same cleanup.                                                                                       | Industry-standard look, but more config and a publishing pipeline for almost no speed gain. Invites a Three.js upgrade that would risk the look.                              | Not now. A's structure keeps B a small step later. |
| C   | Images only.                                                                                                            | Fast, but leaves the organization and quality work undone.                                                                                                                    | Rejected                                           |

## Design

### 1. Lighter (the load)

**What's heavy today:**

- Seven plate PNGs, plus `layer0-dynamic` and `layer3-clean`: about 4.9 MB.
- The 2.7 MB `scene.png` poster.
- About 0.6 MB of masks, maps and sprites.
- Three.js from cdnjs.

**The changes:**

- **Colour plates** (`layer0-dynamic`, `layer1`–`layer6`, `layer3-clean`, `boat-layers`) become lossy WebP at quality about 90. The alpha channel stays lossless, and the colour under transparent pixels is kept exact (`exact`), so texture filtering at plate edges is unchanged. Measured: 4.9 MB → about 0.6 MB.
- **Data images** (`mask*`, `flower-mask`, `sky-open`, `lights`) become lossless WebP. Their pixels are read as data (`getImageData` and lookups in the shaders), so they must not change.
- **Pixel sprites** (`boatman`, `flag`, birds) stay lossless. The seven bird PNGs merge into one atlas next to `sprites.json`, which means fewer requests and a tidier `assets/`.
- **A new poster.** `assets/poster.webp` (about 250 KB) replaces `scene.png` as the first image and the no-WebGL fallback.
- **Loading:** `modulepreload` hints for the JS modules, so they download in parallel instead of one after another.
- **Target:** under 2 MB transferred on first load, with no change in the rendered scene.

**Verification:**

- Render fixed moments (golden hour, sunset, dusk, night, dawn, day), at full view and at two zoomed views, before and after. Compare them by eye and by PSNR.
- Run the existing timeline checks.

### 2. Organized (the repo)

```
index.html
css/cove.css
js/
  main.js                 boot, time, camera, input, wander (orchestration only)
  core/   math.js         clamp, lerp, smoothstep, rnd, mix3 (one copy, used everywhere)
          view.js         art <-> screen maths
          three.js        the single place that reaches Three.js
  world/  daycycle.js     clock, light keys, phaseAt
          schedule.js     the boatman's timetable
          boatpath.js     where the boat is at each moment
          stories.js      places, poems, hit testing
  render/ scene.js        renderer, layers, post-processing
          shaders.js      GLSL
          life.js         boatman, bats, fish, gusts, window shadows
  ui/     ui.js           DOM wiring
  audio/  audio.js        procedural soundscape
assets/                   only what the site loads (optimized)
vendor/three/             pinned three.min.js r128 + its LICENSE (no CDN dependency)
art/                      source art and lossless masters (not loaded by the site)
tools/                    asset pipeline, previews recorder, checks (README inside)
test/                     node:test suites for the pure modules
docs/design/              design notes like this one
.github/workflows/        ci.yml (checks) and pages.yml (deploy)
```

- **Shared helpers.** `clamp`, `lerp`, `ss`, `rnd` and `mix3` are defined once in `core/math.js`. Today they are copied into six files.
- **Three.js.** It is vendored at the same version, and only `core/three.js` reads the global. Every other module imports from there.
- **Source art.**
  - `scene.png`, `layer0.png` and `boat.png` move from `assets/` to `art/`, because the site never loads them.
  - `tools/scene_clean.png`, `tools/layer3-painted.png` and `tools/boatpatch.png` move to `art/` too.
  - The tools write lossless PNG masters to `art/`. One step, `tools/optimize_assets.py`, writes the WebP files the site ships to `assets/`.
- **Tools.**
  - Every script resolves paths from the repo root, has a docstring that says its inputs and outputs, and runs from any folder.
  - `export_layers.py` (it points at `/home/claude/...`), `segment_layers.py` and `build_sprites.py` get fixed paths and readable code. They are documented as one-time origin scripts: their output was refined by hand afterwards.
  - `make_preview.py` (it fakes a preview from the still painting) is replaced by the real recorder used for the current GIFs:
    - a capture server that serves the site and injects the recorder, so production code gets no hooks;
    - a timeline definition for each GIF;
    - an ffmpeg encoder.
  - `tools/requirements.txt` lists numpy, scipy, Pillow and opencv-python-headless.
- **Housekeeping.**
  - Add `.gitignore` and `.editorconfig`.
  - Remove the stray `claude:viewport-fit-sides` meta tag.
  - Add a `<meta name="description">`, Open Graph and Twitter card tags with a 1200×630 share image, so the link looks good when shared. Add a `<noscript>` note.

### 3. The quality bar (dev-only tooling)

- **`package.json`.** It is private, dev dependencies only, and has no runtime dependencies. Scripts:
  - `lint`: ESLint flat config, browser and node globals.
  - `format` and `format:check`: Prettier with a 120-column width; GLSL strings are left alone.
  - `test`: `node --test`.
  - `check:assets`.
  - `check`: runs all of the above.
- **Tests** (pure modules, no browser):
  - the four schedule anchors read 7:40 PM, 8:00 PM, 4:10 AM and 5:30 AM;
  - `phaseAt` inverts the clock;
  - the boat and the walker never jump between frames;
  - he is home before the upstairs light goes out and up before it comes on;
  - view maths round-trips;
  - the story hit order.
- **`check:assets`.** Every `assets/` path referenced in HTML, CSS, JS, JSON and the README exists, and every file in `assets/` is referenced. A size budget fails the check if the shipped assets grow past a set limit.
- **CI:** `.github/workflows/ci.yml` runs `npm ci && npm run check` on every push and pull request.
- **Deploy:** `pages.yml` publishes only the served files (`index.html`, `css/`, `js/`, `assets/`, `vendor/`) to GitHub Pages on push to `main`.

### 4. Polish

- **README rewrite:**
  - a live link and the previews;
  - what it is and what makes it special;
  - a short architecture overview (render pipeline, time model, schedule);
  - the project layout;
  - run, check and tooling instructions, and credits.
- Re-record the preview GIFs only if any visual changed (the goal is that none does).
- **Runtime pass:** confirm the frame cost and the start-up time on a throttled profile, with no console errors and the same behaviour on mobile.

### Phases (each ends with verification and a pause for the owner)

1. **Lighter:** the asset optimization, poster and preload, with the before/after render comparison.
2. **Organized:** folders, shared helpers, vendored Three.js, fixed tools, the recorder, housekeeping.
3. **Quality bar:** package.json, lint, format, tests, asset check, CI and Pages workflows.
4. **Polish:** README, share card, final runtime pass.

## Calls made in this design (owner can override)

- **Formatting.** Prettier reformats every JS and CSS file once. The diff will be large, but after it the style is uniform and enforced. Because the owner commits, the formatting runs as the last step of phase 3, on its own. The owner can then commit it separately from the real changes.
- **Licence.** No licence file is added, so all rights stay reserved by default. The painting and the poems are the owner's. The owner can add one later.
- **Share image.** A 1200×630 golden-hour frame from the live scene.
- **Python tools.** Only scipy and OpenCV can't be installed here, so the scripts that need them get a syntax check and path review instead of a full run. The Pillow/numpy scripts are run.
- **Commit messages.** The owner commits. Each phase ends with suggested commit messages: short, imperative, one topic each ("Convert plates to WebP", "Add asset reference check").

## Left to the builder

- The exact WebP quality for each plate, within "no visible change, PSNR reported".
- The bird atlas layout.
- The ESLint rules beyond the recommended set.
- The size budget value: shipped size plus about 10%.

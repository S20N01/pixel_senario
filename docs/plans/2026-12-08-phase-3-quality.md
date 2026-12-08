# Phase 3: Quality Bar, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the project's quality visible and enforced: lint, formatting, tests and site checks that run on every push, and a deploy that publishes only the served files under versioned URLs.

**Architecture:**

- Dev tooling only. A private `package.json` holds ESLint, Prettier and the scripts. The site keeps no runtime dependencies and no build step.
- Tests use `node:test` on the pure modules (`core/`, `world/`, and `walkerAt` from `render/life.js`).
- Two Node scripts check the site's wiring: `check_assets.mjs` (asset references and the first-load budget) and `check_links.mjs` (imports, `index.html` URLs, preloads and Markdown links).
- GitHub Actions runs `npm run check` on every push and pull request. After CI passes on `main`, a second workflow publishes a staged copy of the site.
- The staged copy puts every served file under `v/<content hash>/` and points `index.html` there with `<base href>`. Pages caches everything for 10 minutes, so a new page can then never load old scripts.

**Tech Stack:** Node 26 (`node:test`, `node:fs`, `node:zlib`, `node:crypto`), ESLint (flat config, `@eslint/js`, `globals`), Prettier 3, GitHub Actions (checkout v7, setup-node v7, configure-pages v6, upload-pages-artifact v5, deploy-pages v5).

**Spec:** `docs/design/2026-12-08-optimize-and-organize.md` (section "The quality bar"; phase 3 of "Phases").

## Global Constraints

- The scene must render byte-identical to phase 2 (commit 450a98a) after every task, the Prettier reformat included.
- No framework, no bundler, no build step. The repo still runs as written from `python3 -m http.server`.
- `?debug`, `?still`, `?phase`, `?t` and `?story`, reduced motion, the phone portrait flow and the no-WebGL fallback keep working.
- No commits (the owner commits). Downloads are limited to ESLint and Prettier with their npm dependencies (dev-only; `node_modules/` is never committed).
- First load stays under 2 MB transferred (the spec's target from phase 1).
- The live site is `https://s20n01.github.io/pixel_senario/`. Today Pages builds from the `main` branch root; the owner switches it to "GitHub Actions".

## Review Focus

1. **Lint fixes that change behaviour.** Removing an "unused" variable whose initializer draws from `Math.random` would shift every later draw. Pinned by the byte-identical stills in Task 1.
2. **URLs under `<base href>`.** Everything the page resolves against the document (CSS, modules, preloads, `fetch`, `Image`, CSS `url()`) must land in `v/<hash>/`. What must stay put (`og:image`, canonical) is absolute. Pinned by the staged-site stills and request list in Task 4.
3. **Deploy trigger.** Pages must deploy only after CI passes on a push to `main`, and must deploy the commit CI checked. Pinned by the conditions in `pages.yml`, reviewed in Task 4.
4. **Prettier semantics.** The reformat must not touch GLSL strings or change what any file does. Pinned by the stills after Task 5.
5. **Vacuous checks.** Each check and test must fail on a real fault. Pinned by the seeded-fault runs in Tasks 2 and 3.

---

### Task 1: Tooling and lint

**Files:**

- Create:
  - `package.json`: `"private": true`, `"type": "module"`, `"engines": { "node": ">=22" }`, devDependencies only (`eslint`, `@eslint/js`, `globals`, `prettier`).
  - `package-lock.json` (written by npm).
  - `eslint.config.js`: `@eslint/js` recommended; browser globals for `js/` and `tools/previews/`; Node globals for `test/`, `tools/*.mjs` and the config files; plus `no-var`, `prefer-const`, `eqeqeq` (`smart`). Ignores `vendor/`, `build/`, `_site/`.
  - `.prettierrc.json`: `printWidth` 120, `singleQuote`. `.prettierignore`: `vendor/`, `assets/`, `art/`, `docs/media/`, `build/`, `_site/`, `package-lock.json`.
- Modify: `js/**` wherever lint finds a real fault. `.gitignore`: add `_site/`.

**Scripts:** `start` (`python3 -m http.server 8000`), `lint`, `format`, `format:check`, `test`, `check:assets`, `check:links`, `check` (all five checks, in that order), `stage`.

- [x] **Step 1:** `npm install -D eslint @eslint/js globals prettier`. Expected: lockfile written, no runtime dependencies.
- [x] **Step 2:** `npm run lint`, then fix each finding without changing behaviour. A finding that is intended code gets a narrow, commented rule exception, not a rewrite.
- [x] **Step 3:** Render the 30 scratch stills. Expected: byte-identical to the phase 2 baseline.

### Task 2: Tests

**Files:** `test/daycycle.test.js`, `test/schedule.test.js`, `test/motion.test.js`, `test/view.test.js`, `test/stories.test.js`.

**Interfaces:** consumes `phaseAt`, `sampleDay`, `CYCLE_SECONDS` (daycycle); `SAILS`, `DOCKS`, `OUT`, `ABOARD`, `EVE`, `MORN`, `PACE`, `upstairsLit` (schedule); `boatAt` (boatpath); `walkerAt` (render/life); `coverScale`, `clampView`, `screenToArt`, `artToScreen`, `ART_W`, `ART_H`, `EDGE` (view); `STORIES`, `HIT_ORDER`, `storyAt`, `celestial` (stories).

- [x] **Step 1:** Write the suites:
  - **daycycle:** `sampleDay(phaseAt(h, m)).clock` reads `h:mm` for every minute of the day; `sampleDay` wraps phases outside [0, 1).
  - **schedule:** `SAILS`, `DOCKS`, `OUT` and `ABOARD` read 7:40 PM, 8:00 PM, 4:10 AM and 5:30 AM; `EVE` and `MORN` only move forward; `PACE` is about 44 art px/s and inside 35–55; the upstairs light is still on when he is through the door (9:51 PM) and goes dark after (10:06 PM), and is back on (3:48 AM) before he comes out.
  - **motion:** sampled at 60 fps over the whole cycle, wrap included: the boat and the walker move under 2 art px a frame; `flip`, `sail`, `furl`, `man`, `wake` and `lampOn` change under 0.1 a frame; the walker appears and disappears faded (alpha under 0.01). (Planned at 0.05 a frame; the boat's turn and its lantern legitimately reach 0.048.)
  - **view:** `screenToArt` inverts `artToScreen` for several window sizes and views; at zoom 1 the art minus its edges covers the window exactly on one axis; a clamped view never shows past the hidden edges.
  - **stories:** `HIT_ORDER` names every story once; where hit boxes overlap the front one wins (oak over cottage, pier over the docked boat); the boat's box follows the boat; the sun's box follows the sun by day and the moon by night; parallax shifts a box; open water with no boat is `null`.
- [x] **Step 2:** `npm test`. Expected: all pass.
- [x] **Step 3:** Seeded faults, on a scratch copy: move `SAILS` a minute, swap two `HIT_ORDER` entries, put a jump in the boat path, invert `screenToArt`. Expected: each fails its suite.

### Task 3: Site checks

**Files:**

- Create `tools/check_assets.mjs` and `tools/check_links.mjs`.
- Modify so every asset name is written down somewhere:
  - `tools/optimize_assets.py`: each `layers.json` entry gains `"file"`, the plate it loads (`layer0-dynamic.webp` for the sky, otherwise `layer<i>.webp`);
  - `assets/layers.json`: the same `"file"` fields;
  - `js/render/scene.js`: load `'assets/' + m.file` instead of building the name.

**Behaviour:**

- `check:assets`:
  - every `assets/…` path written in `index.html`, `css/`, `js/` and the READMEs exists, as does every file a JSON in `assets/` names;
  - every file in `assets/` is referenced;
  - first load stays under 2,000,000 bytes, counting everything served except `assets/share.jpg` (link previews only), with text gzipped as Pages serves it. Prints the total and the headroom.
- `check:links`:
  - every relative import in `js/`, `test/` and `tools/previews/` resolves;
  - every local `src`/`href` in `index.html` exists;
  - the `modulepreload` list equals the module graph from `js/main.js`;
  - every relative link and image in the repo's Markdown resolves.

- [x] **Step 1:** Make the `layers.json` change. Check that `optimize_assets.py` would write the same `layers.json` (run its JSON step with Pillow stubbed out).
- [x] **Step 2:** Write both checks. Expected: both pass on the repo.
- [x] **Step 3:** Seeded faults, on a scratch copy: delete a mask, add a stray asset, break an import, drop a preload, break a README link, add 600 KB to a plate. Expected: each fails with a message naming the file.
- [x] **Step 4:** Stills. Expected: byte-identical.

### Task 4: CI and the versioned deploy

**Files:**

- Create:
  - `tools/stage_site.mjs`: copies the served files (`index.html`, `css/`, `js/`, `assets/`, `vendor/`) to `_site/v/<hash>/`, where `<hash>` is the first 10 hex digits of a SHA-256 over their paths and bytes. Writes `_site/index.html` with `<base href="v/<hash>/">` right after `<meta charset>`. Copies `assets/share.jpg` to `_site/assets/share.jpg` too, the stable address `og:image` names. Refuses if `index.html` has no `<meta charset>` or already has a `<base>`.
  - `.github/workflows/ci.yml`: on push to `main`, pull requests and manual dispatch. Runs `npm ci`, `npm run check` and `python3 -m compileall -q tools`. Read-only permissions.
  - `.github/workflows/pages.yml`: on `workflow_run` of CI (completed, branch `main`) when it succeeded for a push, and on manual dispatch. Checks out the commit CI checked, stages and deploys. Pages permissions only; one deploy at a time.

- [x] **Step 1:** Write the stage script and both workflows.
- [x] **Step 2:** `npm run stage`, serve `_site/` with the stills harness. Expected: byte-identical stills; every request goes to `v/<hash>/` except the page itself and Google Fonts; the same content gives the same hash.
- [x] **Step 3:** `prettier --check` parses both workflows. Read each condition against Review Focus 3.

### Task 5: Prettier and verification

- [x] **Step 1:** `npm run format`, on its own, so it can be its own commit. Read the diff for places where the output reads worse than the original, and fix those narrowly:
  - `daycycle.js`: the colour-key table keeps its rows under `// prettier-ignore`;
  - `index.html`: the clock line keeps its inline run under `<!-- prettier-ignore -->` (whitespace there would show as gaps); the card kicker, time marks and `<noscript>` blocks get line breaks, which cannot render there (a flex row, absolutely placed labels, out-of-flow notes);
  - five comments Prettier left after a closing bracket move above or inside their block.
- [x] **Step 2:** `npm run check`. Expected: all green.
- [x] **Step 3:** Stills from the working tree and from the staged site. Expected: byte-identical to the baseline. Also: every JS file's syntax tree is unchanged by the reformat, the CSS differs only in whitespace, number spelling and quotes, and the page's layout (every element's box and text) is identical with and without JavaScript, at desktop and phone sizes, with a poem open.
- [x] **Step 4:** Without Three.js (the page with its script tag removed) the poster shows and The Oak opens its poem; `?debug=1` boots with no console errors and 20 / 20 files.
- [x] **Step 5:** Write the phase summary: two suggested commits (tooling, tests, checks and CI; then the reformat), and the Pages setting the owner switches.

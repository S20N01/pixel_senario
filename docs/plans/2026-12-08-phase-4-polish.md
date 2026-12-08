# Phase 4: Polish, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the first impression match the work: a README that shows the live scene and explains how it is built, a share image that shows what makes the scene special, clear licensing, and a measured runtime with nothing left loose.

**Architecture:** Documentation, one asset and small fixes. No change to what the scene renders.

**Tech Stack:** Markdown (GitHub-flavoured, with a Mermaid diagram), the stills harness and ffmpeg for the share image, the browser pane for the runtime pass.

**Spec:** `docs/design/2026-12-08-optimize-and-organize.md` (section "Polish"; phase 4 of "Phases").

## Global Constraints

- The scene renders byte-identical to the phase 2 baseline (30 seeded stills). Only `assets/share.jpg` changes on purpose.
- No build step, no new dependencies, no downloads.
- No commits (the owner commits and pushes).
- The live site is `https://s20n01.github.io/pixel_senario/`.

## Owner decisions (2026-12-08)

- **Share image:** night (11:37 PM: the moon, its road on the water, and the lamps lit), replacing golden hour.
- **License:** MIT for the code; the art (painting, plates, sprites, previews) and the poems stay all rights reserved.
- **Credit:** the original painting is by S20N01.
- **GitHub settings (done by Claude with the owner's yes):** Pages source switched to GitHub Actions; the About text, website and topics set.

## Review Focus

1. **README accuracy.** Every number and claim (cycle length, clock times, first-load size, module graph) matches the code. Pinned by reading each against its source in Task 2, and by `check:links` for every path.
2. **License scope.** `LICENSE` must stay plain MIT so GitHub recognises it; the art reservation lives in the README where nobody can miss it.
3. **Share image provenance.** `tools/previews/previews.js` must describe the frame that ships, so `record_previews.py` remakes it.
4. **Runtime regressions.** The scene must stay idle when nothing moves, and boot with no console errors on desktop and phone.

---

### Task 1: Share image and licensing

**Files:**

- Modify `tools/previews/previews.js`: `share-card` at night (`T(0.5)`).
- Modify `assets/share.jpg`: that frame, 1200 × 630, from the scratch share driver (the recorder's exact steps) and ffmpeg (2:1 box downscale, JPEG).
- Modify `index.html`: `og:image:alt` and `twitter:image:alt` describe the night image.
- Create `LICENSE` (MIT, © 2026 S20N01). Modify `package.json`: `license`, `homepage`, `repository`.

- [x] **Step 1:** Make the edits. Expected: `check:assets` still passes (the share image is outside the first-load budget).

### Task 2: README rewrite

Sections: title, live link and CI badge; the preview; what it is and what makes it special; a night in the cove; the way home; explore; how it works (render pipeline, time model, the boatman's schedule, a module diagram); project layout; development (run, URL parameters, checks, assets and previews, deploy); credits and license.

- [x] **Step 1:** Write it, wrapped at 120 columns like `tools/README.md`.
- [x] **Step 2:** Check each claim against the code. `npm run check`. Expected: green.

### Task 3: Runtime pass

- [x] **Step 1:** Measure, in the browser pane: what loads before the poster shows and before the scene is ready; the frame cost at 1280 × 720 and 1920 × 1080; that no frames run while the scene is paused and idle; phone portrait (rotate prompt, Continue) and phone landscape; console errors on the live site.
- [x] **Step 2:** Fix anything that fails, with stills before and after. Record the numbers for the summary.

**Results (live site, 2026-12-08, AMD Radeon Vega 11 integrated GPU, device pixel ratio 1):**

- First visit: 39 requests and 1.55 MB on the wire, in line with `check:assets` (1.53 MB). All 14 modules are preloaded; everything had arrived by 3.2 s on this connection. A repeat visit comes entirely from the cache. Paint timings were not available, because the browser pane was hidden.
- Frame cost (render plus a pixel read to wait for the GPU): 6.2 to 7.0 ms at 1024 × 768, 5.8 to 6.6 ms at 1280 × 720 and 6.3 to 6.8 ms at 1920 × 1080. The cost is the same at every size, because the scene and its bloom are drawn at the painting's own resolution.
- Idle: **failed, then fixed.** While paused, the frame loop never stopped. The idle drift holds still at a nonzero offset when animation time stops, but `busy()` measured the parallax against the pointer target without that drift, so the paused scene re-rendered at full frame rate. The bug dates from 1cad901. `main.js` now has one `parallaxAim()` that both `update()` and `busy()` use. Paused frame requests over 5 s went from 13 to 0, and a single change draws one frame and then stops. All 30 stills are byte-identical before and after.
- Phone: portrait shows the rotate notice, and Continue opens the full scene with its controls. Landscape boots straight into the scene. No console errors from the site on desktop or phone.

### Task 4: Loose ends

- `tools/build_boat_layers.py`: stop copying masters into `art/source/` when `layer3-painted.png` is missing; fail with a clear message instead (`art/source/` is never written by a tool).
- `.git-blame-ignore-revs`: list the Prettier commit (`cf27bf4`) so `git blame` on GitHub skips it.
- Remove the scratch `.claude/launch.json` from the parent folder (made during phase 1, points at deleted scratch files).

- [x] **Step 1:** Make the changes. `python3 -m compileall -q tools`. Expected: no errors.

### Task 5: Verification

- [x] **Step 1:** `npm run check`. Expected: green.
- [x] **Step 2:** Stills from the working tree and the staged site. Expected: byte-identical to the baseline.
- [x] **Step 3:** Write the phase summary with a suggested commit message.

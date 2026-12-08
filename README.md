# Lantern Cove

![Lantern Cove, from golden hour through the night to dawn](docs/media/lantern-cove.gif)

Lantern Cove is a living pixel-art painting of a medieval coast. The cove keeps its own time. The sun goes down behind the castle, windows and lanterns light up, and a boatman sails home to the pier and walks up to his cottage by lantern light. Bats circle the towers, and the moon lays a silver road across the sea until dawn. Everything renders in the browser with Three.js and hand-written shaders, and the soundscape is synthesised live with WebAudio. There are no sound files.

## A night in the cove

The scene loops through golden hour, sunset, dusk, night, before dawn, dawn and day every 3½ minutes.

- **Light.**
  - The low sun throws soft god rays, and haze thickens with distance.
  - After dusk the stars come out, and a faint Milky Way crosses the sky at the deepest hour.
  - The moon rises, crosses and sets, silvering the cloud edges near it. Its path on the water dims when it slips behind cloud.
- **Lamps.**
  - The cottage windows, the door lanterns, the lighthouse and the castle each go on and off on their own schedule. After sunrise they go out one by one, and they come back on in the late afternoon.
  - Fog near a lamp glows with its light.
  - The castle windows and the boat's lantern shine on the water as broken columns of light.
- **People.**
  - At 7:40 PM the boatman casts off from his mooring, and at 8:00 PM he ties up at the end of the pier. He furls the sail, lights his lantern and walks home. Soon after he is in, the upstairs windows go dark.
  - The upstairs light comes on again shortly before 4:10 AM, when he comes out. He walks back down and steps aboard at 5:30, sets his lantern in the boat, hoists the sail and turns back out to his mooring.
  - His lantern swings on its hook and lights the stones as he passes. Its light fades as the sky grows light.
  - Now and then a shadow crosses a lit window.
- **Nature.**
  - Gusts of wind sweep across the cove from left to right: trees bend, leaves tear loose, the flag snaps, the chimney smoke leans and a dark ripple runs over the sea.
  - Fish leap and splash. Their ripples, like the ones you make, travel across the water and rock the boat.
  - Bats circle the castle at night, birds cross the sky by day, and fireflies drift.
- **Sound** (off until you turn it on).
  - The sea in slow swells and wind that follows the gusts.
  - Crickets and an owl at night, gulls by day.
  - A castle bell that tolls the hour, and a lute playing in an old mode.
  - Opening a place plays a short chime and brings up its own sounds: the hearth's crackle, the boat's creaking hull, water lapping at the pier.

### The way home

![At night the boatman sails to the pier and walks home with his lantern; at dawn he returns and sails back out](docs/media/the-way-home.gif)

Close up on the pier: the boat comes in and the boatman carries his lantern home. Then, at dawn, he comes back down and sails out to his mooring. The sailing is sped up, but his walk plays at its real pace.

## Explore

- Click or tap the oak, the cottage, the lighthouse, the boat, the castle, the sun (or the moon) or the pier to read a short poem. The poems change after dark.
- Drag to look around. Scroll or pinch to zoom in up to 3×. Double-click or double-tap to return to the full view.
- Drag the time bar to choose the hour. **Wander** tours the places by itself.
- Click the water to send a ripple, or the night sky for a shooting star.
- On a phone, turn it sideways for the full view. If you hold it upright, the page asks you to rotate it, and you can choose to continue in portrait.

| Key   | Action                 |
| ----- | ---------------------- |
| 1–7   | Open a place           |
| ← →   | Previous or next place |
| Esc   | Close the poem         |
| Space | Pause or play          |
| M     | Sound on or off        |
| F     | Fullscreen             |

If you prefer reduced motion, the scene starts paused and the camera cuts instead of gliding. Without WebGL the page shows the still painting, and the poems still open.

## Run it

Serve the folder with any static server, then open http://localhost:8000:

```
python3 -m http.server
```

It does not work from `file://`. Three.js r128 is vendored in `vendor/three/`; only the fonts load from Google Fonts.

These URL parameters help with screenshots and debugging:

- `?phase=0.5`: time of day, from 0 (golden hour) to 1
- `?still=1`: start paused
- `?t=12`: animation time in seconds
- `?story=lighthouse`: open a place
- `?debug=1`: exposes `window.__cove`

To check a change the way CI does (Node 22 or later; the tooling is dev-only):

```bash
npm ci
npm run check   # lint, format check, tests, asset and link checks
```

## How it is made

The original painting, `art/source/scene.png`, is cut into seven depth plates: sky, mountains, castle island, sea, lighthouse cliff, cottage and foreground. Masks mark where wind and water move them. The renderer draws the plates into a 1672 × 941 target, one texel per pixel of the painting. It then adds bloom and light shafts and scales the result to the screen with a sharp pixel filter. One grading step recolours every plate for the time of day and lights the windows from a light map. Night is real darkness with real lamps, not a dimmed copy of the picture.

## Files

- `index.html`, `css/cove.css`: the page and its interface.
- `js/main.js`: start-up, time, camera, gestures, keyboard, places and wander. It wires the modules below together.
- `js/core/`: what every module shares. `math.js` (clamp, lerp, smoothstep, random), `view.js` (art and screen
  coordinates) and `three.js`, the one module that reaches Three.js.
- `js/world/`: the scene's time and story, with no rendering.
  - `daycycle.js`: the time-of-day model (colour keys, sun, moon, lamps, clock), and `phaseAt`, which turns a clock
    time into a point in the cycle.
  - `schedule.js`: the boatman's timetable. Four clock times (sails 7:40 PM, docks 8:00 PM, comes out 4:10 AM, aboard
    5:30 AM) set when he does everything, including when his upstairs window goes dark and lights again.
  - `boatpath.js`: where the boat is at each hour, and its sail.
  - `stories.js`: the places, their poems, and which one is under the pointer.
- `js/render/`: `scene.js` (the Three.js renderer), `shaders.js` (its GLSL) and `life.js` (the boatman's walk, bats,
  fish, gusts and window shadows).
- `js/ui/ui.js`: the interface wiring. `js/audio/audio.js`: the procedural soundscape.
- `vendor/three/`: Three.js r128, pinned (see `vendor/README.md`).
- `assets/`: only what the site loads, written by `tools/optimize_assets.py` and `tools/record_previews.py`:
  - The seven depth plates and their masks: `layer0-dynamic.webp` (the sky without the painted sun), `layer1-6.webp`,
    `layer3-clean.webp` (the sea without the painted sun path), `mask*.webp`, `flower-mask.webp`, `layers.json`.
  - The light map and the open-sky mask: `lights.webp`, `sky-open.webp`.
  - Sprites: `birds.webp` (seven birds in one atlas), `flag.webp`, `boatman.webp` (his walk, painted by
    `tools/build_boatman.py`), `sprites.json`.
  - The boat in layers (wake, reflection, sail, furled sail, hull, lantern, boatman, near side of the hull):
    `boat-layers.webp`.
  - `poster.webp`: the painting, shown while the scene loads and when WebGL is not available.
  - `share.jpg`: the picture shown when the link is shared.
- `art/source/`: the original painting `scene.png` and the hand-made inputs the tools start from.
- `art/masters/`: the lossless PNG and JSON masters the tools write.
- `docs/media/`: the previews, `lantern-cove.gif` (the whole cycle) and `the-way-home.gif` (the boat at the pier).
- `docs/design/`, `docs/plans/`: design notes and the plans the work followed.
- `tools/`: the asset pipeline, the preview recorder, the site checks and the deploy staging. See `tools/README.md`.
- `test/`: `node:test` suites for the pure modules: the clock, the boatman's timetable, smooth motion, view maths
  and hit testing.
- `package.json`, `eslint.config.js`, `.prettierrc.json`: dev tooling only. The site has no runtime dependencies.
- `.github/workflows/`: `ci.yml` runs `npm run check` on every push and pull request; `pages.yml` publishes the
  site to GitHub Pages once CI passes on `main`.

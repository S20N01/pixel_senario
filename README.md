# Lantern Cove

[![CI](https://github.com/S20N01/pixel_senario/actions/workflows/ci.yml/badge.svg)](https://github.com/S20N01/pixel_senario/actions/workflows/ci.yml)

A living pixel-art painting of a medieval coast. The sun sets behind the castle, the lamps come on one by one, and a
boatman sails home and walks up to his cottage by lantern light. A full day passes every 3½ minutes.

**[Open the live scene →](https://s20n01.github.io/pixel_senario/)**

![Lantern Cove, from golden hour through the night to dawn](docs/media/lantern-cove.gif)

## What makes it special

- **One painting, brought to life.** The painting is cut into seven depth plates that move with parallax, bend in the
  wind and ripple on the water. The scene renders at the painting's own 1672 × 941 resolution, so every painted pixel
  stays a crisp pixel on screen, at any window size and up to 3× zoom.
- **A real night.** Night is not a darkened copy of the picture. One grading step relights every plate for the hour,
  the windows glow from a light map made from the painting, and the lamps, the moon and the boat's lantern light the
  fog and the water.
- **Time is one number.** The light, the sun and moon, the lamps, the boat and the boatman are all pure functions of
  the time of day. Scrubbing, pausing and jumping to any hour always agree, and the tests can check a whole day
  without a browser.
- **A boatman with a timetable.** Four clock times set his day, and how long each move takes sets the rest. His
  upstairs window goes dark after he comes home and lights again before he comes out.
- **No sound files.** The sea, the wind, crickets, gulls, the castle bell and a lute are synthesised live with
  WebAudio.
- **Plain files, no build step.** Hand-written ES modules and GLSL, with Three.js r128 vendored. A first visit loads
  about 1.5 MB, a budget that CI enforces.

## A night in the cove

The scene loops through golden hour, sunset, dusk, night, before dawn, dawn and day.

- **Light.**
  - The low sun throws soft god rays, and haze thickens with distance.
  - After dusk the stars come out, and a faint Milky Way crosses the sky at the deepest hour.
  - The moon rises, crosses and sets, silvering the cloud edges near it. Its road on the water dims when it slips
    behind cloud.
- **Lamps.**
  - The cottage windows, the door lanterns, the lighthouse and the castle each keep their own hours. The castle goes
    dark a little before 1 AM. The rest go out one by one at dawn and come back on through the afternoon.
  - Fog near a lamp glows with its light.
  - The castle windows and the boat's lantern shine on the water as broken columns of light.
- **People.**
  - At 7:40 PM the boatman casts off from his mooring, and at 8:00 PM he ties up at the end of the pier. He furls the
    sail, lights his lantern and walks home. Soon after he is in, the upstairs windows go dark.
  - The upstairs light comes on again shortly before 4:10 AM, when he comes out. He walks back down and steps aboard
    at 5:30, sets his lantern in the boat, hoists the sail and turns back out to his mooring.
  - His lantern swings on its hook and lights the stones as he passes. Its light fades as the sky grows light.
  - Now and then a shadow crosses a lit window.
- **Nature.**
  - Gusts of wind sweep across the cove from left to right: trees bend, leaves tear loose, the flag snaps, the chimney
    smoke leans and a dark ripple runs over the sea.
  - The painted smoke from the cottage chimney sways and streams upward, pinned at the chimney like the flag at its pole.
  - Fish leap and splash. Their ripples, like the ones you make, travel across the water and rock the boat.
  - Bats circle the castle at night, birds cross the sky by day, and fireflies drift.
- **Sound** (off until you turn it on).
  - The sea in slow swells, and wind that follows the gusts.
  - Crickets and an owl at night, gulls by day.
  - A castle bell that tolls the hour, and a lute playing in an old mode.
  - Opening a place plays a short chime and brings up its own sounds: the hearth's crackle, the boat's creaking hull,
    water lapping at the pier.

### The way home

![At night the boatman sails to the pier and walks home with his lantern; at dawn he returns and sails back out](docs/media/the-way-home.gif)

Close up on the pier: the boat comes in and the boatman carries his lantern home. At dawn he comes back down and sails
out to his mooring. The sailing is sped up here; his walk plays at its real pace.

## Explore

- Click or tap the oak, the cottage, the lighthouse, the boat, the castle, the sun (or the moon) or the pier to read a
  short poem. The poems change after dark.
- Drag to look around. Scroll or pinch to zoom in up to 3×. Double-click or double-tap to return to the full view.
- Drag the time bar to choose the hour. **Wander** tours the places by itself.
- Click the water to send a ripple, or the night sky for a shooting star.
- On a phone, turn it sideways for the full view. Held upright, the page asks you to rotate it, and you can choose to
  continue in portrait.

| Key   | Action                 |
| ----- | ---------------------- |
| 1–7   | Open a place           |
| ← →   | Previous or next place |
| Esc   | Close the poem         |
| Space | Pause or play          |
| M     | Sound on or off        |
| F     | Fullscreen             |

With reduced motion turned on, the scene starts paused and the camera cuts instead of gliding. Without WebGL the page
shows the still painting, and the poems still open.

## How it works

### The render pipeline

```
seven plates, sprites, fog,      ──►  the scene at 1672 × 941,   ──┬─► bright pass + blur at 418 × 235 ──► bloom
glows and particles, graded           one texel per painted pixel  └─► light shafts, while the sun is up
for the hour                                                                  │
                                                                              ▼
                              composite to the screen: pan and zoom, sharp-bilinear upscale, bloom, rays, vignette
```

Each plate is a textured quad under an orthographic camera measured in art pixels. Its fragment shader grades it for
the hour, moves what the wind and water masks allow, and adds stars, ripples and the reflections of the moon and the
lamps. The post passes add bloom and light shafts. The composite pass then pans and zooms the finished frame and
magnifies it with a sharp-bilinear filter, so texel edges stay crisp at any scale and zooming costs nothing extra.

### Time

`js/world/daycycle.js` turns a phase `d` from 0 to 1 into everything the light needs: colour keys blended with
smoothstep, the sun and moon, five lamp groups, the birds and the clock. The cycle starts at 6:42 PM, and the clock
is not linear: the evening and the night take most of the 3½ minutes, and the daytime hours pass in about 20 seconds.
`phaseAt(h, m)` reads the clock backwards, so the rest of the code can speak in clock times.

### The boatman's schedule

`js/world/schedule.js` holds four clock times: he casts off at 7:40 PM, ties up at 8:00 PM, comes out at 4:10 AM and
steps aboard at 5:30 AM. Everything else follows from how long each move takes. His walking pace, about 40 art px/s,
is the one that gets him from his door to the boat on time. The boat's path (`boatpath.js`) and his walk
(`render/life.js`) read the same timetable, so they cannot drift apart, and the upstairs light is timed from when he
gets home and when he comes out. The tests in `test/` pin all of it.

### Modules

```mermaid
flowchart LR
  main["main.js<br/>time, camera, input"]
  subgraph world["world/: pure, tested"]
    daycycle[daycycle.js]
    schedule[schedule.js]
    boatpath[boatpath.js]
    stories[stories.js]
  end
  subgraph render["render/"]
    scene[scene.js]
    life[life.js]
    shaders[shaders.js]
  end
  ui[ui/ui.js]
  audio[audio/audio.js]
  three[core/three.js]
  main --> scene & ui & audio & stories & daycycle
  scene --> life & shaders & boatpath & schedule & daycycle & three
  life --> schedule & shaders & three
  boatpath --> schedule --> daycycle
```

`core/math.js` (shared helpers) and `core/view.js` (art and screen coordinates) are used throughout and left out of
the diagram. `core/three.js` is the only module that reaches Three.js.

## Project layout

```
index.html, css/       the page and its interface
js/
  main.js              start-up, time, camera, gestures, keyboard, places and wander
  core/                math.js (shared helpers), view.js (art ↔ screen), three.js (the one door to Three.js)
  world/               daycycle.js, schedule.js, boatpath.js, stories.js: time and story, no rendering
  render/              scene.js (renderer and post), shaders.js (GLSL), life.js (boatman, bats, fish, gusts)
  ui/, audio/          the interface wiring and the procedural soundscape
assets/                only what the site loads: WebP plates, masks and sprites, JSON, the poster, the share image
vendor/three/          Three.js r128, pinned (see vendor/README.md)
art/                   the original painting and hand-made inputs (source/), the lossless masters (masters/)
tools/                 asset pipeline, preview recorder, site checks and deploy staging (see tools/README.md)
test/                  node:test suites for the pure modules
docs/                  the previews (media/), the design and the plans the work followed
.github/workflows/     ci.yml runs the checks; pages.yml deploys once they pass on main
```

## Development

### Run it

Serve the folder with any static server, then open http://localhost:8000. It does not work from `file://`.

```bash
python3 -m http.server
```

These URL parameters help with screenshots and debugging:

- `?phase=0.5`: time of day, from 0 (golden hour) to 1
- `?still=1`: start paused
- `?t=12`: animation time in seconds
- `?story=lighthouse`: open a place
- `?debug=1`: exposes `window.__cove`

### Check it

The tooling is dev-only (Node 22 or later); the site itself has no dependencies.

```bash
npm ci
npm run check
```

`npm run check` runs what CI runs on every push and pull request:

- `lint`: ESLint.
- `format:check`: Prettier.
- `test`: the clock for every minute of the day, the boatman's timetable, smooth motion over a whole day at 60 fps,
  the view maths and hit testing.
- `check:assets`: every asset exists and is used, and a first visit stays under 2 MB.
- `check:links`: imports resolve, the preload list matches the module graph, and every relative link and image in the
  Markdown resolves.

### Art and previews

The site's images are built from lossless masters in `art/`, and the README previews and share image are recorded
from the live scene. Both are described in [tools/README.md](tools/README.md).

### Deploy

A push to `main` runs CI. When it passes, `pages.yml` stages the site (`npm run stage`) and publishes it to GitHub
Pages. The staged copy puts every file under `v/<content hash>/`, so a new deploy never mixes with scripts and styles
cached from the last one. Building and deploying are separate jobs, so if a deploy fails, re-running the failed job
publishes the build that was already made.

## Credits

- The original painting is by S20N01.
- [Three.js](https://threejs.org) r128 (MIT), vendored in `vendor/three/`.
- Fonts: [Cormorant Garamond](https://fonts.google.com/specimen/Cormorant+Garamond) and
  [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans), from Google Fonts (SIL Open Font License).

## License

The code is released under the [MIT License](LICENSE). The artwork (the painting, plates, sprites and previews in
`art/`, `assets/` and `docs/media/`) and the poems are © 2026 S20N01, all rights reserved.

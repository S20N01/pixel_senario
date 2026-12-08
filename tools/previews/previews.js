// What tools/record_previews.py records: the README previews and the share image.
//
// A preview renders `sets` of frames on a canvas of `canvas` px (pixel ratio 1) through the camera `view`, and is
// encoded at `size` px to `out` (relative to the repo root). A frame is { s, dt }: the scene clock in seconds of the
// 210 s day, and the seconds of animation played since the previous frame. Each set starts with WARM_UP seconds of
// play, so the ripples, smoke and birds are already moving. In a GIF every frame lasts `frame` seconds, except a set's
// first and last, which are held for `hold` seconds.
import { walkerAt } from '../../js/render/life.js';
import { PUSH_OFF, boatAt } from '../../js/world/boatpath.js';
import { CYCLE_SECONDS } from '../../js/world/daycycle.js';
import { DOCKS, EVE, MORN, OUT, PACE, SAILS } from '../../js/world/schedule.js';

export const WARM_UP = 8;

const FULL_VIEW = { cx: 836, cy: 470.5, zoom: 1 };
const PIER_VIEW = { cx: 1170, cy: 718, zoom: 2.26 };
const T = (d) => d * CYCLE_SECONDS; // day phase -> seconds of the cycle

/* ---------- The way home: the boatman's evening and morning at the pier ---------- */

const FRAME = 0.16; // s per GIF frame
const STEP = 22 / 3 / PACE; // s of scene time per walk-cycle frame (a 22 px stride over three frames)
const WALK = STEP / FRAME; // playback speed at which every GIF frame shows the next walk frame
const EDGE_X = 784; // the pier view's left edge, in art px
const MOORING_TRIP = 18.06; // s from pushing off to reaching the mooring
const CUT = 0.05; // s; speed changes land just before a pose change

/** Frame times from s0 to s1. `keys` are [s, speed] pairs: scene seconds per GIF second, linear between keys. */
function timeline(keys, s0, s1) {
  const speed = (s) => {
    if (s <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (s <= keys[i][0]) {
        const [a, va] = keys[i - 1],
          [b, vb] = keys[i];
        return va + ((vb - va) * (s - a)) / (b - a);
      }
    }
    return keys[keys.length - 1][1];
  };
  const times = [];
  for (let s = s0; s <= s1 + 1e-9; s += FRAME * speed(s)) times.push(s);
  // animation (water, smoke, the walk cycle) plays at most one walk step per frame, however fast the clock runs
  return times.map((s, i) => ({ s, dt: Math.min(i ? s - times[i - 1] : 0, STEP) }));
}

/** The boatman's feet x at scene second s, or null while he is indoors. */
function feetX(s) {
  const d = (s / CYCLE_SECONDS) % 1,
    w = walkerAt(d, boatAt(d));
  return w ? w.feet.x : null;
}

function wayHome() {
  const E = EVE.map(T),
    M = MORN.map(T),
    sails = T(SAILS),
    docks = T(DOCKS),
    push = T(PUSH_OFF);
  const moored = push + MOORING_TRIP;
  let leaves = E[7]; // he walks out of view on his way home ...
  while (feetX(leaves) !== null && feetX(leaves) > EDGE_X) leaves += 0.01;
  let enters = T(OUT); // ... and back into it in the morning
  while (feetX(enters) === null || feetX(enters) < EDGE_X) enters += 0.01;

  const evening = timeline(
    [
      [sails, 5],
      [docks - 2, 5],
      [docks, 2],
      [E[1] - CUT, 2],
      [E[1], WALK],
      [E[2] - CUT, WALK],
      [E[2], 1.5],
      [E[5] - CUT, 1.5],
      [E[5], WALK],
    ],
    sails - 0.5,
    leaves + 0.3,
  );
  const morning = timeline(
    [
      [enters, WALK],
      [M[3] - CUT, WALK],
      [M[3], 1.5],
      [M[4] - CUT, 1.5],
      [M[4], WALK],
      [M[5] - CUT, WALK],
      [M[5], 1.5],
      [M[6], 1.5],
      [M[6] + 0.3, 2],
      [push + 0.8, 2],
      [push + 2.5, 5],
      [moored - 2.5, 5],
      [moored - 0.3, 1.5],
    ],
    enters - 0.1,
    moored + 1.9,
  );
  return [
    { frames: evening, hold: [0.8, 0.8] },
    { frames: morning, hold: [0.6, 1.2] },
  ];
}

/* ---------- The previews ---------- */

export const PREVIEWS = {
  'lantern-cove': {
    out: 'docs/media/lantern-cove.gif',
    canvas: [1920, 1080],
    size: [640, 360],
    colors: 256,
    frame: 0.17,
    view: FULL_VIEW,
    sets: () => [
      {
        frames: Array.from({ length: 40 }, (_, k) => ({ s: (k * CYCLE_SECONDS) / 40, dt: CYCLE_SECONDS / 40 })),
        hold: [0.92, 0.17],
      },
    ],
  },
  'the-way-home': {
    out: 'docs/media/the-way-home.gif',
    canvas: [1120, 630],
    size: [560, 315],
    colors: 96,
    frame: FRAME,
    view: PIER_VIEW,
    sets: wayHome,
  },
  'share-card': {
    out: 'assets/share.jpg',
    canvas: [2400, 1260],
    size: [1200, 630],
    quality: 86,
    view: FULL_VIEW,
    sets: () => [{ frames: [{ s: T(0.5), dt: 0 }] }], // 11:37 PM: the moon's road and the lamps lit
  },
};

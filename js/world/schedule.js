// The boatman's timetable. Four clock times make the whole schedule; everything else follows from them and from
// how long each move takes. boatpath.js sails the boat, life.js walks him, scene.js lights the house to match.
import { smoothstep } from '../core/math.js';
import { CYCLE_SECONDS, phaseAt } from './daycycle.js';

export const SAILS = phaseAt(19, 40); // casts off from his mooring
export const DOCKS = phaseAt(20, 0); // ties up at the end of the pier
export const OUT = phaseAt(4, 10); // comes out of the cottage
export const ABOARD = phaseAt(5, 30); // steps into his boat

export const sec = (s) => s / CYCLE_SECONDS; // seconds of the cycle, as day phase
const steps = (t, secs) => secs.reduce((ts, s) => ts.concat(ts[ts.length - 1] + sec(s)), [t]); // when each step starts, then the end

// His way between the cottage door and the end of the pier, in art px.
export const WALK_PATH = [
  [425, 640], // the doorstep
  [438, 655],
  [448, 676], // the landing
  [456, 700],
  [476, 724], // a little right, then straight down the stone steps
  [612, 818], // the slabs along the water
  [650, 842],
  [720, 854],
  [790, 850],
  [860, 832], // the pier
  [1000, 828],
  [1074, 826],
];
export function polyLen(pts) {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return n;
}

// He walks at the pace that takes him from the door at OUT onto the boat at ABOARD (about 40 art px/s), and home at the same pace.
// Under about 35 or over about 55 art px/s his steps (tools/build_boatman.py) start to look slow or hurried.
const HOP = 0.945; // seconds to step between the pier and the bow
const WALK = (ABOARD - sec(HOP) - OUT) * CYCLE_SECONDS;
export const PACE = polyLen(WALK_PATH) / WALK;

// Evening, from 3 s after the boat ties up: he stands, walks to his lantern, lifts it from the hull, lights it, waits a moment,
// walks to the bow, hops onto the pier and walks home. EVE[i] is when step i starts; the last entry is when he is through the door.
export const EVE = steps(DOCKS + sec(3.15), [0.63, 1.155, 0.63, 0.525, 0.63, 1.386, HOP, WALK]);
// Morning: he walks down, hops aboard (MORN[2] is ABOARD), walks to the lantern spot, sets the lantern down, walks to his seat and sits.
export const MORN = steps(OUT, [WALK, HOP, 1.386, 0.63, 1.113, 0.63]);

// The upstairs windows go dark soon after he is in, and light again just before he comes out.
const BED = EVE[EVE.length - 1] + sec(1.5),
  RISE = OUT - sec(4.5),
  FADE = sec(2.5);
export function upstairsLit(d) {
  return 1 - smoothstep(BED, BED + FADE, d) * (1 - smoothstep(RISE, RISE + FADE, d));
}

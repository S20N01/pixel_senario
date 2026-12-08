// The boat's whole day as a pure function of the day phase d (scrubbing and pausing stay consistent).
// Art px (x right, y down). x, y is the pivot (the sprite's px 125,150); flip 1 = facing left as painted, -1 = facing right.
// Its times come from the boatman's timetable (schedule.js), so the boat and the walking boatman cannot drift apart.
import { clamp, smoothstep } from '../core/math.js';
import { SAILS, DOCKS, OUT, EVE, MORN, sec } from './schedule.js';

const e = (u) => u * u * (3 - 2 * u);
const bez = (p0, p1, p2, p3, u) => {
  const v = 1 - u,
    a = v * v * v,
    b = 3 * v * v * u,
    c = 3 * v * u * u,
    d = u * u * u;
  return { x: a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], y: a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1] };
};

const MOOR = [1350, 615]; // painted mooring
const DOCK = [1192, 826]; // bow just right of the pier's last post

// Evening: it sails in, the sail comes down as it ties up, its own figure stands (the walking boatman takes over), and he puts its lantern out.
const WAKE_IN = [SAILS, SAILS + sec(1.68)],
  WAKE_OUT = [DOCKS - sec(2.31), DOCKS + sec(0.42)];
const SAIL_DOWN = [DOCKS + sec(0.42), DOCKS + sec(2.52)],
  FURL = [DOCKS + sec(1.68), DOCKS + sec(2.94)];
const STAND = [EVE[0], EVE[1]],
  LAMP_OUT = [EVE[4] + sec(0.105), EVE[5]];
// Morning: he sits, hoists the sail and pushes off, turns for the mooring, sails out and turns back to face the shore.
const SIT = [MORN[5], MORN[6]],
  HOIST = [MORN[6] + sec(0.126), MORN[6] + sec(2.226)];
export const PUSH_OFF = HOIST[1];
const MOORED = PUSH_OFF + sec(18.06);

export function boatAt(d) {
  const night = d < OUT; // the evening trip in, or the dawn trip out
  const p = night
    ? bez(MOOR, [1300, 760], [1250, 826], DOCK, e(clamp((d - SAILS) / (DOCKS - SAILS), 0, 1)))
    : bez(DOCK, [1250, 800], [1330, 720], MOOR, e(clamp((d - PUSH_OFF) / (MOORED - PUSH_OFF), 0, 1)));
  if (night) {
    return {
      x: p.x,
      y: p.y,
      flip: 1,
      sail: 1 - smoothstep(SAIL_DOWN[0], SAIL_DOWN[1], d),
      furl: smoothstep(FURL[0], FURL[1], d),
      man: 1 - smoothstep(STAND[0], STAND[1], d),
      wake: smoothstep(WAKE_IN[0], WAKE_IN[1], d) * (1 - smoothstep(WAKE_OUT[0], WAKE_OUT[1], d)),
      lampOn: 1 - smoothstep(LAMP_OUT[0], LAMP_OUT[1], d),
    };
  }
  return {
    x: p.x,
    y: p.y,
    flip:
      d < MOORED
        ? Math.cos(Math.PI * smoothstep(PUSH_OFF + sec(0.63), PUSH_OFF + sec(2.31), d))
        : -Math.cos(Math.PI * smoothstep(MOORED, MOORED + sec(1.68), d)),
    sail: smoothstep(HOIST[0], HOIST[1], d),
    furl: 1 - smoothstep(HOIST[0], HOIST[0] + sec(1.05), d),
    man: smoothstep(SIT[0], SIT[1], d),
    wake: smoothstep(PUSH_OFF, PUSH_OFF + sec(2.1), d) * (1 - smoothstep(MOORED - sec(2.73), MOORED - sec(0.42), d)),
    lampOn: smoothstep(PUSH_OFF + sec(0.63), PUSH_OFF + sec(1.68), d),
  };
}

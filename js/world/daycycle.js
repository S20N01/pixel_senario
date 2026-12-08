// Pure time-of-day model: d in [0,1) -> grading, sun, moon, lamp groups, birds and clock.
import { clamp, lerp, mix3, smoothstep } from '../core/math.js';

export const CYCLE_SECONDS = 210;

// Flat key layout: mul(3) add(3) sat skyTop skyHz(3) fogTint(3) fogA pool lampTint stars flies refl bloomThr bloomAmt vignette night haze(3) hazeA
// prettier-ignore
const DAY = [1, 1, 1, 0, 0, 0, 1.00, 1.00, 0, 0, 0, .95, .92, .88, 1.00, 0.00, 0, 0, .15, 1, .86, .30, .22, 0, .98, .88, .74, .05];
// prettier-ignore
const KEYS = [
  [0.00, DAY],
  [0.12, DAY],
  [0.22, [1.06, .93, .80, .01, 0, 0, 1.12, .95, .09, .035, 0, 1, .86, .72, 1.00, .10, .2, 0, .35, .55, .84, .38, .28, .05, .95, .62, .40, .16]],
  [0.31, [.56, .54, .70, .02, .012, .035, .85, .74, .16, .07, .035, .62, .58, .70, .92, .45, .6, .35, .8, 0, .62, .60, .36, .5, .42, .36, .52, .24]],
  [0.40, [.30, .34, .50, .008, .012, .03, .55, .75, .02, .03, .06, .34, .38, .52, .82, .90, 1, 1, 1, 0, .45, .90, .44, 1, .13, .15, .26, .32]],
  [0.64, [.30, .34, .50, .008, .012, .03, .55, .75, .02, .03, .06, .34, .38, .52, .82, .90, 1, 1, 1, 0, .45, .90, .44, 1, .13, .15, .26, .32]],
  [0.74, [.44, .43, .60, .016, .010, .04, .65, .85, .08, .04, .08, .46, .45, .62, .90, .65, .8, .4, .4, 0, .55, .70, .40, .7, .30, .28, .45, .28]],
  [0.82, [.98, .82, .80, .04, 0, .02, 1.05, .95, .10, .05, .03, 1, .82, .80, 1.00, .12, .2, 0, .1, .5, .82, .40, .28, .1, .95, .72, .68, .20]],
  [0.90, DAY],
  [1.00, DAY],
];

const CLOCK = [
  [0, 18 * 60 + 42],
  [0.12, 19 * 60 + 10],
  [0.27, 19 * 60 + 58],
  [0.34, 20 * 60 + 40],
  [0.52, 24 * 60],
  [0.64, 26 * 60 + 30],
  [0.74, 28 * 60 + 50],
  [0.82, 29 * 60 + 40],
  [0.9, 30 * 60 + 30],
  [1, 42 * 60 + 42],
];

const LAMP_COLOR = [1.0, 0.72, 0.42];

function clockText(d) {
  let m = CLOCK[CLOCK.length - 1][1];
  for (let i = 0; i < CLOCK.length - 1; i++) {
    const a = CLOCK[i],
      b = CLOCK[i + 1];
    if (d >= a[0] && d < b[0]) {
      m = lerp(a[1], b[1], (d - a[0]) / (b[0] - a[0]));
      break;
    }
  }
  m = Math.floor(m) % 1440;
  const h24 = Math.floor(m / 60),
    mm = m % 60;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return h + ':' + (mm < 10 ? '0' : '') + mm + (h24 < 12 ? ' AM' : ' PM');
}

// The clock read backwards: the day phase at which it shows h:mm (24-hour; times before 6:42 PM are the next morning).
export function phaseAt(h, m = 0) {
  let t = h * 60 + m;
  if (t < CLOCK[0][1]) t += 1440;
  for (let i = 0; i < CLOCK.length - 1; i++) {
    const [d0, t0] = CLOCK[i],
      [d1, t1] = CLOCK[i + 1];
    if (t < t1) return d0 + ((d1 - d0) * (t - t0)) / (t1 - t0) + 1e-9; // a hair past, so the clock already reads h:mm
  }
  return 0;
}

export function sampleDay(dIn) {
  const d = ((dIn % 1) + 1) % 1;

  let i = 0;
  while (i < KEYS.length - 2 && d >= KEYS[i + 1][0]) i++;
  const k0 = KEYS[i],
    k1 = KEYS[i + 1];
  const t = smoothstep(k0[0], k1[0], d);
  const v = k0[1].map((x, j) => lerp(x, k1[1][j], t));

  const sunY =
    d < 0.12
      ? 285
      : d < 0.27
        ? lerp(285, 405, smoothstep(0.12, 0.27, d))
        : d < 0.78
          ? 405
          : d < 0.9
            ? lerp(405, 285, smoothstep(0.78, 0.9, d))
            : 285;
  const sunVis = d < 0.5 ? 1 - smoothstep(0.25, 0.29, d) : smoothstep(0.77, 0.8, d);
  const low = clamp((sunY - 285) / 100, 0, 1);

  let moonX = 860,
    moonY = 335,
    moonVis = 0,
    moonPath = 0;
  if (d >= 0.34 && d <= 0.74) {
    const s = (d - 0.34) / 0.4;
    moonX = 860 + 640 * s;
    moonY = 335 - 240 * Math.sin(Math.PI * s);
    moonVis = smoothstep(0.33, 0.36, d) * (1 - smoothstep(0.72, 0.75, d));
    moonPath = moonVis * clamp((335 - moonY) / 60, 0, 1);
  }

  const pulse = (a, b) => smoothstep(a, a + 0.012, d) * (1 - smoothstep(b, b + 0.012, d));

  return {
    d,
    mul: v.slice(0, 3),
    add: v.slice(3, 6),
    sat: v[6],
    skyTop: v[7],
    skyHz: v.slice(8, 11),
    fogTint: v.slice(11, 14),
    fogA: v[14],
    pool: v[15],
    lampTint: mix3([1, 1, 1], [1.15, 0.97, 0.74], v[16]),
    lampColor: LAMP_COLOR.slice(),
    stars: v[17],
    flies: v[18],
    refl: v[19],
    bloomThr: v[20],
    bloomAmt: v[21],
    vignette: v[22],
    night: v[23],
    haze: v.slice(24, 27),
    hazeA: v[27],
    milky: smoothstep(0.4, 0.47, d) * (1 - smoothstep(0.64, 0.71, d)),
    sun: {
      x: 1133,
      y: sunY,
      vis: sunVis,
      core: mix3([0.992, 0.98, 0.89], [1, 0.8, 0.55], low),
      rim: mix3([0.99, 0.925, 0.785], [0.96, 0.62, 0.4], low),
      glow: (0.26 + 0.12 * low) * sunVis,
    },
    moon: { x: moonX, y: moonY, vis: moonVis, path: moonPath },
    rays: {
      x: 1133,
      y: sunY,
      amt: sunVis * (1.0 + 0.2 * low) * (1 - smoothstep(372, 400, sunY)),
      thr: 0.7 - 0.14 * low,
      col: mix3(
        mix3([1.0, 0.86, 0.62], [1.0, 0.6, 0.34], low),
        [1.0, 0.7, 0.62],
        smoothstep(0.74, 0.82, d) * (1 - smoothstep(0.9, 0.97, d)),
      ),
    },
    // 0 upstairs windows, 1 downstairs windows, 2 door lanterns and lamp post, 3 lighthouse lamp, 4 castle windows; all out by day.
    // The upstairs windows also go dark while the boatman sleeps: scene.js applies upstairsLit() from schedule.js.
    groups: [
      1 - pulse(0.858, 0.974),
      1 - pulse(0.862, 0.962),
      1 - pulse(0.866, 0.968),
      1 - pulse(0.872, 0.955),
      1 - pulse(0.56, 0.98),
    ],
    birds: Math.max(1 - smoothstep(0.24, 0.32, d), smoothstep(0.8, 0.88, d)),
    clock: clockText(d),
    period:
      d < 0.14
        ? 'Golden hour'
        : d < 0.28
          ? 'Sunset'
          : d < 0.38
            ? 'Dusk'
            : d < 0.7
              ? 'Night'
              : d < 0.78
                ? 'Before dawn'
                : d < 0.9
                  ? 'Dawn'
                  : 'Day',
  };
}

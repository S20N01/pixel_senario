// The boat's whole day as a pure function of the day phase d (scrubbing and pausing stay consistent).
// Art px (x right, y down). x, y is the pivot (the sprite's px 125,150); flip 1 = facing left as painted, -1 = facing right.
import { NIGHT_STAND, DAWN_SIT } from './life.js';   // the figure's seat times come from the walker's own chain, so they cannot drift apart

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const e = (u) => u * u * (3 - 2 * u);
const bez = (p0, p1, p2, p3, u) => {
  const v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
  return { x: a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], y: a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1] };
};

const MOOR = [1350, 615];     // painted mooring
const DOCK = [1192, 826];     // bow just right of the pier's last post

export function boatAt(d) {
  const night = d < 0.67;            // the evening trip in, or the dawn trip out
  const p = night
    ? bez(MOOR, [1300, 760], [1250, 826], DOCK, e(clamp((d - 0.330) / 0.086, 0, 1)))
    : bez(DOCK, [1250, 800], [1330, 720], MOOR, e(clamp((d - 0.882) / 0.086, 0, 1)));
  if (night) {
    return {
      x: p.x, y: p.y, flip: 1,
      sail: 1 - ss(0.418, 0.428, d), furl: ss(0.424, 0.430, d), man: 1 - ss(NIGHT_STAND[0], NIGHT_STAND[1], d),
      wake: ss(0.330, 0.338, d) * (1 - ss(0.405, 0.418, d)), lampOn: 1 - ss(0.4455, 0.448, d),
    };
  }
  return {
    x: p.x, y: p.y,
    flip: d < 0.93 ? Math.cos(Math.PI * ss(0.885, 0.893, d)) : -Math.cos(Math.PI * ss(0.968, 0.976, d)),
    sail: ss(0.872, 0.882, d), furl: 1 - ss(0.872, 0.877, d), man: ss(DAWN_SIT[0], DAWN_SIT[1], d),
    wake: ss(0.882, 0.892, d) * (1 - ss(0.955, 0.966, d)), lampOn: ss(0.885, 0.890, d),
  };
}

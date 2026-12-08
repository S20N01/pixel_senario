// Small numeric helpers shared by every module.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Hermite step from 0 at a to 1 at b, as GLSL smoothstep. */
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Uniform random number in [a, b). */
export const rnd = (a, b) => a + Math.random() * (b - a);
/** Uniform random integer in [a, b]. */
export const rint = (a, b) => Math.floor(rnd(a, b + 1));

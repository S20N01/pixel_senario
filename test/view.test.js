import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ART_H, ART_W, EDGE, artToScreen, clampView, coverScale, screenToArt } from '../js/core/view.js';

const SIZES = [
  [1280, 720],
  [1920, 1080],
  [390, 844],
  [800, 1200],
  [2560, 1080],
];
const VIEWS = [
  { cx: 836, cy: 470.5, zoom: 1 },
  { cx: 1170, cy: 718, zoom: 2.26 },
  { cx: 235, cy: 165, zoom: 2.4 },
];
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

test('screenToArt inverts artToScreen', () => {
  for (const [w, h] of SIZES) {
    for (const v of VIEWS) {
      for (const [x, y] of [
        [0, 0],
        [ART_W, ART_H],
        [300, 470],
        [1335.5, 570.25],
      ]) {
        const s = artToScreen(v, w, h, x, y),
          back = screenToArt(v, w, h, s.x, s.y);
        near(back.x, x, `x at ${w}x${h}`);
        near(back.y, y, `y at ${w}x${h}`);
      }
    }
  }
});

test('at zoom 1 the art, less its hidden edges, just covers the window', () => {
  for (const [w, h] of SIZES) {
    const s = coverScale(w, h),
      across = (ART_W - 2 * EDGE) * s,
      down = (ART_H - 2 * EDGE) * s;
    assert.ok(across >= w - 1e-9 && down >= h - 1e-9, `${w}x${h} is not covered`);
    assert.ok(Math.abs(across - w) < 1e-9 || Math.abs(down - h) < 1e-9, `${w}x${h} is overscaled`);
  }
});

test('a clamped view never shows past the hidden edges', () => {
  for (const [w, h] of SIZES) {
    for (const zoom of [1, 1.7, 3]) {
      for (const [cx, cy] of [
        [0, 0],
        [ART_W, ART_H],
        [0, ART_H],
        [ART_W / 2, ART_H / 2],
      ]) {
        const v = clampView({ cx, cy, zoom }, w, h);
        const tl = screenToArt(v, w, h, 0, 0),
          br = screenToArt(v, w, h, w, h);
        const label = `${w}x${h} zoom ${zoom} at ${cx},${cy}`;
        assert.ok(tl.x >= EDGE - 1e-9 && tl.y >= EDGE - 1e-9, `top left shows the edge: ${label}`);
        assert.ok(br.x <= ART_W - EDGE + 1e-9 && br.y <= ART_H - EDGE + 1e-9, `bottom right shows the edge: ${label}`);
      }
    }
  }
});

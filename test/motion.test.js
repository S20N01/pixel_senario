// The boat and the boatman are pure functions of the day phase. Sampled at 60 fps over the whole cycle, nothing may jump.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CYCLE_SECONDS, sampleDay } from '../js/world/daycycle.js';
import { boatAt } from '../js/world/boatpath.js';
import { walkerAt } from '../js/render/life.js';

const N = CYCLE_SECONDS * 60;
const frames = Array.from({ length: N + 1 }, (_, i) => {
  const d = (i % N) / N; // the last frame wraps back to the first
  const boat = boatAt(d);
  return { d, boat, walker: walkerAt(d, boat) };
});
const pairs = frames.slice(1).map((f, i) => [frames[i], f]);
const at = (f) => sampleDay(f.d).clock;
const MAX_PX = 2; // art px per frame, 120 px/s: twice his walking pace
const MAX_CHANGE = 0.1; // per frame: no switch faster than a sixth of a second

test('the boat never moves more than 2 art px in a frame, across the wrap too', () => {
  for (const [a, b] of pairs) {
    assert.ok(Math.hypot(b.boat.x - a.boat.x, b.boat.y - a.boat.y) < MAX_PX, `boat jumps at ${at(b)}`);
  }
});

test('the boat turns, rigs and lights its lantern gradually', () => {
  for (const key of ['flip', 'sail', 'furl', 'man', 'wake', 'lampOn']) {
    for (const [a, b] of pairs) assert.ok(Math.abs(b.boat[key] - a.boat[key]) < MAX_CHANGE, `${key} jumps at ${at(b)}`);
  }
});

test('the boatman never moves more than 2 art px in a frame', () => {
  for (const [a, b] of pairs) {
    if (!a.walker || !b.walker) continue;
    const step = Math.hypot(b.walker.feet.x - a.walker.feet.x, b.walker.feet.y - a.walker.feet.y);
    assert.ok(step < MAX_PX, `boatman jumps ${step.toFixed(2)} px at ${at(b)}`);
  }
});

test('the boatman fades in and out instead of popping', () => {
  let changes = 0;
  for (const [a, b] of pairs) {
    if (!a.walker === !b.walker) continue;
    changes++;
    assert.ok((a.walker || b.walker).alpha < 0.01, `boatman pops at ${at(b)}`);
  }
  assert.equal(changes, 4, 'he appears and leaves twice a day');
});

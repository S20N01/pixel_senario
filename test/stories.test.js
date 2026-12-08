import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phaseAt, sampleDay } from '../js/world/daycycle.js';
import { boatAt } from '../js/world/boatpath.js';
import { HIT_ORDER, STORIES, celestial, displayName, storyAt } from '../js/world/stories.js';

const still = () => ({ x: 0, y: 0 }); // no parallax
const DAY = sampleDay(0.93);
const NIGHT = sampleDay(0.5);
const idAt = (x, y, day, shift, boat) => storyAt(x, y, day, shift, boat)?.id ?? null;

test('HIT_ORDER names every story exactly once', () => {
  assert.deepEqual([...HIT_ORDER].sort(), STORIES.map((s) => s.id).sort());
});

test('the rail is numbered 01 to 07, and every place has an evening and a night poem', () => {
  assert.deepEqual(
    STORIES.map((s) => s.n),
    ['01', '02', '03', '04', '05', '06', '07'],
  );
  for (const s of STORIES) {
    for (const v of ['evening', 'night']) assert.ok(s[v].title && s[v].poem, `${s.id} ${v}`);
  }
});

test('where hit boxes overlap, the front one wins', () => {
  assert.equal(idAt(150, 300, DAY, still, null), 'oak'); // the oak's trunk in front of the cottage
  const d = phaseAt(21, 0),
    boat = boatAt(d); // the boat waits at the pier
  assert.equal(idAt(1105, 800, sampleDay(d), still, boat), 'dock');
  assert.equal(idAt(1150, 800, sampleDay(d), still, boat), 'boat');
});

test('the boat is found where the boat is', () => {
  const d = phaseAt(19, 50),
    boat = boatAt(d),
    day = sampleDay(d); // under way to the pier
  assert.equal(idAt(boat.x, boat.y - 40, day, still, boat), 'boat');
  assert.equal(idAt(boat.x, boat.y - 40, day, still, null), null);
});

test('story 06 is the sun by day and the moon by night', () => {
  const sun = celestial(DAY),
    moon = celestial(NIGHT);
  assert.equal(sun.kind, 'sun');
  assert.equal(idAt(sun.x, sun.y, DAY, still, null), 'sun');
  assert.equal(moon.kind, 'moon');
  assert.equal(idAt(moon.x, moon.y, NIGHT, still, null), 'sun');
  assert.equal(
    displayName(
      STORIES.find((s) => s.id === 'sun'),
      NIGHT,
    ),
    'The moon',
  );
});

test('parallax moves a hit box with its layer', () => {
  const lighthouse = STORIES.find((s) => s.id === 'lighthouse');
  const shift = (layer) => (layer === lighthouse.layer ? { x: 50, y: 0 } : { x: 0, y: 0 });
  assert.equal(idAt(760, 300, DAY, still, null), null);
  assert.equal(idAt(760, 300, DAY, shift, null), 'lighthouse');
});

test('open water with no boat is nothing', () => {
  assert.equal(idAt(1400, 700, DAY, still, null), null);
});

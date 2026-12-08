import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phaseAt, sampleDay } from '../js/world/daycycle.js';
import { ABOARD, DOCKS, EVE, MORN, OUT, PACE, SAILS, upstairsLit } from '../js/world/schedule.js';

const clock = (d) => sampleDay(d).clock;
const HOME = EVE.at(-1); // through the cottage door

test('the four anchors read 7:40 PM, 8:00 PM, 4:10 AM and 5:30 AM', () => {
  assert.deepEqual([SAILS, DOCKS, OUT, ABOARD].map(clock), ['7:40 PM', '8:00 PM', '4:10 AM', '5:30 AM']);
});

test('each step of the evening and the morning starts after the one before', () => {
  for (const steps of [EVE, MORN]) steps.slice(1).forEach((t, i) => assert.ok(t > steps[i], `step ${i + 1}`));
});

test('the evening runs from docking to bed, and the morning boards on time', () => {
  assert.ok(EVE[0] > DOCKS && HOME < OUT);
  assert.equal(MORN[0], OUT);
  assert.ok(Math.abs(MORN[2] - ABOARD) < 1e-12, 'MORN[2] is when he steps aboard');
});

test('he walks at about 44 art px/s, inside the 35 to 55 his steps are drawn for', () => {
  assert.equal(Math.round(PACE), 44);
  assert.ok(PACE > 35 && PACE < 55);
});

test('the upstairs light goes out once after he is in, and is back on before he comes out', () => {
  assert.equal(upstairsLit(HOME), 1, 'still lit when he reaches the door');
  assert.equal(upstairsLit(phaseAt(0, 0)), 0, 'dark by midnight');
  assert.equal(upstairsLit(OUT), 1, 'lit again when he comes out');
  // between the door and coming out it fades down once and up once, with no flicker
  let turns = 0,
    dir = 0;
  for (let d = HOME, prev = upstairsLit(HOME); d <= OUT; d += 1e-5) {
    const v = upstairsLit(d),
      step = Math.sign(v - prev);
    if (step && step !== dir) {
      turns++;
      dir = step;
    }
    prev = v;
  }
  assert.equal(turns, 2);
});

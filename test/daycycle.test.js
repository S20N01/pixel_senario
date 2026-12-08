import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phaseAt, sampleDay } from '../js/world/daycycle.js';

const clockText = (h, m) => `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
// Every minute of the cycle in order: 6:42 PM round to 6:41 PM the next evening.
const MINUTES = Array.from({ length: 1440 }, (_, i) => {
  const t = (18 * 60 + 42 + i) % 1440;
  return [Math.floor(t / 60), t % 60];
});

test('the cycle starts at 6:42 PM', () => {
  assert.equal(sampleDay(0).clock, '6:42 PM');
});

test('phaseAt inverts the clock for every minute of the day', () => {
  for (const [h, m] of MINUTES) assert.equal(sampleDay(phaseAt(h, m)).clock, clockText(h, m), `phaseAt(${h}, ${m})`);
});

test('phaseAt moves forward through the cycle and stays inside it', () => {
  const phases = MINUTES.map(([h, m]) => phaseAt(h, m));
  phases.forEach((d, i) => {
    assert.ok(d >= 0 && d < 1, `phaseAt(${MINUTES[i]}) = ${d}`);
    if (i > 0) assert.ok(d > phases[i - 1], `phaseAt(${MINUTES[i]}) is not after the minute before`);
  });
});

test('sampleDay wraps phases outside [0, 1)', () => {
  assert.deepEqual(sampleDay(1.25), sampleDay(0.25));
  assert.deepEqual(sampleDay(-0.25), sampleDay(0.75));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatClock, targetMinutes, timerState } from '../client/src/lib/timer.js';

const startedAt = '2026-12-07T09:00:00.000Z';
const at = (seconds) => new Date(startedAt).getTime() + seconds * 1000;

test('a full Session counts down from 25:00 and shows exact remaining time', () => {
  assert.equal(timerState({ kind: 'full', startedAt }, at(0)).label, '25:00');
  assert.equal(timerState({ kind: 'full', startedAt }, at(1)).label, '24:59');
  assert.equal(timerState({ kind: 'full', startedAt }, at(10 * 60)).label, '15:00');
  assert.equal(timerState({ kind: 'full', startedAt }, at(25 * 60 - 1)).label, '00:01');
});

test('at 0:00 the timer turns into calm overtime with whole minutes past the target', () => {
  const s = { kind: 'full', startedAt };
  assert.deepEqual(timerState(s, at(25 * 60)), { overtime: true, remainingSeconds: 0, overtimeMinutes: 0, label: '25:00 ✓ · +0m' });
  assert.equal(timerState(s, at(25 * 60 + 59)).label, '25:00 ✓ · +0m');
  assert.equal(timerState(s, at(26 * 60)).label, '25:00 ✓ · +1m');
  assert.equal(timerState(s, at(25 * 60 + 61 * 60)).label, '25:00 ✓ · +61m');
});

test('the server clock offset corrects a wrong browser clock', () => {
  const s = { kind: 'full', startedAt };
  // Browser clock is 10 minutes behind the server: the server says 5 minutes have passed.
  const clientNow = at(5 * 60) - 10 * 60_000;
  assert.equal(timerState(s, clientNow, 10 * 60_000).label, '20:00');
});

test('a start time in the future (clock skew) never shows more than the full target', () => {
  assert.equal(timerState({ kind: 'full', startedAt }, at(-30)).label, '25:00');
});

test('Light Sessions use their shorter target', () => {
  assert.equal(targetMinutes('light'), 15);
  assert.equal(timerState({ kind: 'light', startedAt }, at(60)).label, '14:00');
  assert.equal(timerState({ kind: 'light', startedAt }, at(15 * 60 + 120)).label, '15:00 ✓ · +2m');
  assert.equal(formatClock(65), '01:05');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextUnattempted, openTarget, trackSummary, upNext } from '../client/src/lib/launchpad.js';

const p = (id) => ({ id, title: id.toUpperCase(), kind: 'code' });
const tracks = [
  { id: 'dsa', title: 'DSA', topics: [
    { id: 'loops', title: 'Loops', problems: [p('a'), p('fresh'), p('b')] },
    { id: 'arrays', title: 'Arrays', problems: [p('c')] },
  ] },
  { id: 'maths', title: 'Maths', topics: [{ id: 'nt', title: 'Number theory', problems: [p('m1')] }] },
];
const entry = (extra = {}) => ({ fresh: false, sealed: false, attemptCount: 0, ...extra });
const activity = (problems = {}, openAttempts = []) => ({ problems, openAttempts });
const topics = { loops: { status: 'current' }, arrays: { status: 'locked' }, nt: { status: 'current' } };

test('an open Attempt wins over everything else', () => {
  const step = upNext({
    tracks, topics: { ...topics, loops: { status: 'skill-gap' } }, suggested: ['dsa'],
    activity: activity({ a: entry(), m1: entry({ attemptCount: 1 }) }, [{ problemId: 'm1', attemptId: 'x' }]),
  });
  assert.equal(step.mode, 'resume');
  assert.equal(step.problem.id, 'm1');
  assert.equal(step.track.id, 'maths');
  assert.equal(step.attemptId, 'x');
});

test("with a Track override only that Track's open Attempt counts", () => {
  const act = activity({ a: entry(), m1: entry() }, [{ problemId: 'm1', attemptId: 'x' }]);
  const step = upNext({ tracks, topics, activity: act, suggested: ['dsa'], override: 'dsa' });
  assert.equal(step.mode, 'start');
  assert.equal(step.problem.id, 'a');
});

test('an active Skill Gap on the Track comes before starting its Current Topic', () => {
  const act = activity({ a: entry({ attemptCount: 2 }), fresh: entry({ fresh: true }), b: entry({ attemptCount: 1 }) });
  const step = upNext({ tracks, topics: { ...topics, loops: { status: 'skill-gap' }, arrays: { status: 'current' } }, activity: act, suggested: ['dsa'] });
  assert.equal(step.mode, 'repair');
  assert.equal(step.topic.id, 'loops');
  assert.equal(step.problem.id, 'a'); // every Problem attempted: revisit the first non-Fresh one
});

test("starts the weight-suggested Track's next unattempted Problem, skipping Fresh and sealed ones", () => {
  const act = activity({ a: entry({ attemptCount: 1 }), fresh: entry({ fresh: true }), b: entry() });
  const step = upNext({ tracks, topics, activity: act, suggested: ['dsa', 'maths'] });
  assert.deepEqual([step.mode, step.track.id, step.topic.id, step.problem.id], ['start', 'dsa', 'loops', 'b']);
  assert.equal(openTarget(step), '/problem?id=b');
  assert.equal(nextUnattempted(tracks[0].topics[0], { a: entry({ sealed: true }), b: entry({ sealed: true }) }), null);
});

test('without a Problem to open the target is the Track page; no Tracks means idle', () => {
  const step = upNext({ tracks, topics: { ...topics, loops: { status: 'locked' } }, activity: activity(), suggested: ['dsa'] });
  assert.equal(step.problem, null);
  assert.equal(openTarget(step), '/tracks/dsa');
  assert.equal(upNext({ tracks: [], topics: {}, activity: activity() }).mode, 'idle');
});

test('Track summaries count Mastered Topics and expose the Current Topic checks', () => {
  const summary = trackSummary(tracks[0], {
    loops: { status: 'mastered' }, arrays: { status: 'current', breadth: { passed: 1, total: 3 }, depth: { passed: 0, total: 2 } },
  });
  assert.deepEqual([summary.mastered, summary.total, summary.skillGaps, summary.current.id], [1, 2, 0, 'arrays']);
  assert.deepEqual(summary.breadth, { passed: 1, total: 3 });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextFreshProblem, topicStatuses } from '../src/mastery.js';

// Content in the shape loadContent returns. Each Topic has a two-shape
// Breadth Check and one Depth question.
const topic = (id, order, requires = []) => ({
  id, title: id, order, requires, problems: [],
  breadth: [{ problem: `${id}-a`, shape: 'one' }, { problem: `${id}-b`, shape: 'two' }],
  depth: [{ id: `${id}-why`, question: 'Why?' }],
});
const tracks = [
  { id: 'dsa', topics: [topic('loops', 1), topic('arrays', 2, ['loops', 'number-theory']), topic('strings', 3)] },
  { id: 'maths', topics: [topic('number-theory', 1)] },
];
const passed = (id) => ({ breadthPassed: [`${id}-a`, `${id}-b`], depthPassed: [`${id}-why`] });

test('with no Progress, the first Topic of each Track is current and the rest are locked', () => {
  const s = topicStatuses(tracks, {});
  assert.equal(s.loops.status, 'current');
  assert.equal(s['number-theory'].status, 'current');
  assert.equal(s.arrays.status, 'locked');
  assert.equal(s.strings.status, 'locked');
  assert.deepEqual(s.arrays.lockedBy, ['Master "loops" first', 'Master "number-theory" first']);
});

test('a Topic is Mastered only when both Breadth and Depth Checks are passed', () => {
  const breadthOnly = topicStatuses(tracks, { dsa: { topics: { loops: { breadthPassed: ['loops-a', 'loops-b'] } } } });
  assert.equal(breadthOnly.loops.status, 'current');
  assert.deepEqual(breadthOnly.loops.breadth, { passed: 2, total: 2 });
  assert.deepEqual(breadthOnly.loops.depth, { passed: 0, total: 1 });

  const depthOnly = topicStatuses(tracks, { dsa: { topics: { loops: { depthPassed: ['loops-why'] } } } });
  assert.equal(depthOnly.loops.status, 'current');

  const both = topicStatuses(tracks, { dsa: { topics: { loops: passed('loops') } } });
  assert.equal(both.loops.status, 'mastered');
  assert.deepEqual(both.loops.lockedBy, []);
});

test('passes for Problems or questions not in the check do not count', () => {
  const s = topicStatuses(tracks, { dsa: { topics: { loops: { breadthPassed: ['loops-a', 'other'], depthPassed: ['nope'] } } } });
  assert.deepEqual(s.loops.breadth, { passed: 1, total: 2 });
  assert.deepEqual(s.loops.depth, { passed: 0, total: 1 });
});

test('a Topic with an empty check can never be Mastered', () => {
  const empty = [{ id: 'dsa', topics: [{ ...topic('loops', 1), depth: [] }, topic('arrays', 2)] }];
  const s = topicStatuses(empty, { dsa: { topics: { loops: passed('loops') } } });
  assert.equal(s.loops.status, 'current');
  assert.equal(s.arrays.status, 'locked');
});

test('cross-Track requires: the next Topic stays locked until the other Track\'s Topic is Mastered', () => {
  const loopsDone = topicStatuses(tracks, { dsa: { topics: { loops: passed('loops') } } });
  assert.equal(loopsDone.arrays.status, 'locked');
  assert.deepEqual(loopsDone.arrays.lockedBy, ['Master "number-theory" first']);

  const both = topicStatuses(tracks, {
    dsa: { topics: { loops: passed('loops') } },
    maths: { topics: { 'number-theory': passed('number-theory') } },
  });
  assert.equal(both.arrays.status, 'current');
  assert.equal(both.strings.status, 'locked'); // one Topic at a time
});

test('a Mastered Topic flagged as a Skill Gap shows skill-gap and still unlocks the next Topic', () => {
  const s = topicStatuses(tracks, { dsa: { topics: { loops: { ...passed('loops'), skillGap: true } } } });
  assert.equal(s.loops.status, 'skill-gap');
  assert.deepEqual(s.arrays.lockedBy, ['Master "number-theory" first']);
});

test('Fresh selection requires Mastered and excludes every Problem with an Attempt', () => {
  const problems = [{ id: 'ordinary' }, { id: 'a', fresh: true }, { id: 'b', fresh: true }];
  for (const status of ['current', 'locked', 'skill-gap']) {
    assert.equal(nextFreshProblem(problems, status, []), null);
  }
  assert.equal(nextFreshProblem(problems, 'mastered', []).id, 'a');
  assert.equal(nextFreshProblem(problems, 'mastered', ['a']).id, 'b');
  assert.equal(nextFreshProblem(problems, 'mastered', ['a', 'b']), null);
});

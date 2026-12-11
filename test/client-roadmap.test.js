import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockers, matchesFilter, startsExpanded, topicPath } from '../client/src/lib/roadmap.js';

const tracks = [
  { id: 'dsa', title: 'DSA', topics: [{ id: 'loops', requires: [] }, { id: 'arrays', requires: ['loops', 'number-theory'] }] },
  { id: 'maths', title: 'Maths', topics: [{ id: 'number-theory', requires: [] }] },
];

test('blockers: previous Topic plus cross-Track prerequisites that are not Mastered', () => {
  const topics = { loops: { status: 'current' }, arrays: { status: 'locked' }, 'number-theory': { status: 'current' } };
  const [dsa] = tracks;
  assert.deepEqual(blockers(tracks, dsa, dsa.topics[1], topics).map((b) => [b.topic.id, b.sameTrack]), [['loops', true], ['number-theory', false]]);
  topics.loops.status = 'skill-gap';
  assert.deepEqual(blockers(tracks, dsa, dsa.topics[1], topics).map((b) => b.topic.id), ['number-theory']);
});

test('filters and default expansion', () => {
  assert.equal(matchesFilter('focus', 'skill-gap'), true);
  assert.equal(matchesFilter('focus', 'mastered'), false);
  assert.equal(matchesFilter('mastered', 'skill-gap'), false);
  assert.equal(matchesFilter('all', 'locked'), true);
  assert.deepEqual(['current', 'skill-gap', 'mastered', 'locked'].map(startsExpanded), [true, true, false, false]);
  assert.equal(topicPath('maths', 'number-theory'), '/tracks/maths#topic-number-theory');
});

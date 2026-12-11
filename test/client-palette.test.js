import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildItems, fuzzyScore, groupResults, search } from '../client/src/lib/palette.js';

const p = (id, title = id.toUpperCase()) => ({ id, title, kind: 'code' });
const tracks = [
  { id: 'dsa', title: 'DSA', topics: [
    { id: 'loops', title: 'Loops', problems: [p('right-triangle', 'Right triangle of stars'), p('sealed-one'), p('fresh-a', 'Fresh loop')] },
    { id: 'arrays', title: 'Arrays', problems: [p('locked-sum', 'Locked sum')] },
  ] },
  { id: 'maths', title: 'Maths', topics: [{ id: 'number-theory', title: 'Number theory', problems: [p('gcd', 'Greatest common divisor')] }] },
];
const topics = { loops: { status: 'current' }, arrays: { status: 'locked' }, 'number-theory': { status: 'current' } };
// /api/activity omits Problems of locked Topics and marks the others of a sealed Topic.
const problems = {
  'right-triangle': { fresh: false, sealed: false },
  'sealed-one': { fresh: false, sealed: true },
  'fresh-a': { fresh: true, sealed: false },
  gcd: { fresh: false, sealed: false },
};
const build = (extra = {}) => buildItems({ tracks, topics, problems, problemsReady: true, activeSession: null, theme: 'dark', ...extra });
const labels = (items, group) => items.filter((i) => i.group === group).map((i) => i.label);

test('fuzzy matching is a case-insensitive subsequence match that prefers prefixes and word starts', () => {
  assert.equal(fuzzyScore('zzz', 'Right triangle'), null);
  assert.equal(fuzzyScore('', 'anything'), 0);
  assert.notEqual(fuzzyScore('rtri', 'Right triangle of stars'), null);
  assert.ok(fuzzyScore('loop', 'Loops') > fuzzyScore('loop', 'Selection of options'));
  assert.ok(fuzzyScore('tri', 'Triangle') > fuzzyScore('tri', 'Right triangle'));
  assert.ok(fuzzyScore('tri', 'Right triangle') > fuzzyScore('tri', 'Catering')); // a word start beats a mid-word hit
  assert.notEqual(fuzzyScore('start light', 'Start Light Session'), null); // spaces in the query are ignored
  assert.equal(fuzzyScore('LOOPS', 'loops') !== null, true);
});

test('locked and sealed Problems are never offered, even when they match the query exactly', () => {
  const items = build();
  assert.deepEqual(labels(items, 'Problems'), ['Right triangle of stars', 'Fresh loop', 'Greatest common divisor']);
  assert.deepEqual(search(items, 'Locked sum').filter((i) => i.group === 'Problems'), []);
  assert.deepEqual(search(items, 'sealed-one').filter((i) => i.group === 'Problems'), []);
  assert.ok(!items.some((i) => i.run.to?.includes('locked-sum') || i.run.to?.includes('sealed-one')));
});

test('no Problems at all until the activity has been read fresh', () => {
  assert.deepEqual(labels(build({ problemsReady: false }), 'Problems'), []);
  assert.ok(labels(build({ problemsReady: false }), 'Tracks').length > 0);
});

test('Problems, Topics and Tracks link to their routes; locked Topics are still reachable but marked', () => {
  const items = build();
  const byLabel = (l) => items.find((i) => i.label === l);
  assert.deepEqual(byLabel('Right triangle of stars').run, { to: '/problem?id=right-triangle' });
  assert.equal(byLabel('Right triangle of stars').hint, 'Loops · DSA');
  assert.equal(byLabel('Fresh loop').badge, 'Fresh');
  assert.deepEqual(byLabel('Loops').run, { to: '/tracks/dsa#topic-loops' });
  assert.equal(byLabel('Arrays').badge, 'Locked');
  assert.deepEqual(byLabel('Maths').run, { to: '/tracks/maths' });
});

test('actions follow the Session: start choices without one, finish while one runs', () => {
  const idle = labels(build(), 'Actions');
  assert.deepEqual(idle, ['Go to Today', 'Go to Review', 'Toggle Ask drawer', 'Switch to Warm Paper (light theme)',
    'Start Light Session', 'Start DSA Session', 'Start Maths Session']);
  const running = labels(build({ activeSession: { id: 's1', track: 'dsa', kind: 'full' }, theme: 'light' }), 'Actions');
  assert.deepEqual(running, ['Go to Today', 'Go to Review', 'Toggle Ask drawer', 'Switch to Warm Obsidian (dark theme)', 'Finish Session']);
  assert.deepEqual(build().find((i) => i.id === 'start-maths').run, { action: 'start-session', track: 'maths' });
});

test('search ranks the best match first, caps results, and shows a short list for an empty query', () => {
  const items = build();
  assert.equal(search(items, 'greatest')[0].label, 'Greatest common divisor');
  assert.equal(search(items, 'loops')[0].label, 'Loops');
  assert.equal(search(items, 'theme')[0].run.action, 'toggle-theme');
  assert.equal(search(items, 'ask')[0].run.action, 'toggle-ask');
  assert.equal(search(items, 'review')[0].run.to, '/review');
  assert.deepEqual(search(items, 'qqqq'), []);
  const empty = search(items, '', { emptyPerGroup: 2 });
  assert.equal(empty.filter((i) => i.group === 'Actions').length, 2);
  assert.ok(search(items, 'a', { limit: 5 }).length <= 5);
});

test('groups follow the rank of their best result so the top match is first on screen', () => {
  const items = build();
  const ranked = search(items, 'loops');
  const grouped = groupResults(ranked);
  assert.equal(grouped[0].items[0], ranked[0]);
  assert.equal(grouped[0].group, 'Topics');
  assert.deepEqual(grouped.flatMap((g) => g.items).sort((a, b) => a.id.localeCompare(b.id)), [...ranked].sort((a, b) => a.id.localeCompare(b.id)));
  // No query: the fixed group order, Actions first.
  assert.deepEqual(groupResults(search(items, '')).map((g) => g.group), ['Actions', 'Problems', 'Topics', 'Tracks']);
});

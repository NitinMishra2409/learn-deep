import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

const write = async (root, file, data) => {
  await mkdir(join(root, file, '..'), { recursive: true });
  await writeFile(join(root, file), JSON.stringify(data));
};

// Fixture: DSA loops (1) -> arrays (2, requires Maths number-theory).
async function withArraysProblem(app) {
  await write(app.root, 'content/dsa/arrays/problems/max-element.json',
    { title: 'Max element', kind: 'code', statement: 'Print the largest of n numbers.' });
}

test('Topic status, check progress and lock reasons come from content plus Progress files', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await write(app.root, 'content/dsa/loops/topic.json', {
    title: 'Loop pattern printing', order: 1, requires: [],
    breadth: [{ problem: 'right-triangle', shape: 'triangle' }, { problem: 'diamond', shape: 'symmetric' }],
    depth: [{ id: 'why-nested', question: 'Why does the inner loop bound depend on i?' }],
  });
  await write(app.root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['right-triangle'] } } });

  const { topics } = await app.getJson('/api/progress');
  assert.deepEqual(topics.loops, {
    status: 'current', lockedBy: [], breadth: { passed: 1, total: 2 }, depth: { passed: 0, total: 1 },
    breadthPassed: ['right-triangle'], depthPassed: [],
  });
  assert.equal(topics.arrays.status, 'locked');
  assert.deepEqual(topics.arrays.lockedBy, ['Master "Loop pattern printing" first', 'Master "Number theory" first']);
  assert.equal(topics['number-theory'].status, 'current');
});

test('a Problem in a locked Topic cannot be opened or attempted', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await withArraysProblem(app);

  const res = await app.get('/api/problems/max-element');
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /locked.*Master "Loop pattern printing" first/);
  assert.equal((await app.request('POST', '/api/problems/max-element/attempts')).status, 403);
  assert.equal((await app.get('/api/problems/max-element/attempts')).status, 403);
  // The current Topic's Problems still open.
  assert.equal((await app.get('/api/problems/right-triangle')).status, 200);
});

test('once the required Topics are Mastered, the next Topic unlocks', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await withArraysProblem(app);
  const checks = { breadth: [{ problem: 'p', shape: 's' }], depth: [{ id: 'q', question: 'Why?' }] };
  await write(app.root, 'content/dsa/loops/topic.json', { title: 'Loops', order: 1, ...checks });
  await write(app.root, 'content/maths/number-theory/topic.json', { title: 'Number theory', order: 1, ...checks });
  const passed = { breadthPassed: ['p'], depthPassed: ['q'] };
  await write(app.root, 'data/progress/dsa.json', { topics: { loops: passed } });
  assert.equal((await app.get('/api/problems/max-element')).status, 403); // Maths still missing

  await write(app.root, 'data/progress/maths.json', { topics: { 'number-theory': passed } });
  const { topics } = await app.getJson('/api/progress');
  assert.equal(topics.loops.status, 'mastered');
  assert.equal(topics.arrays.status, 'current');
  assert.equal((await app.get('/api/problems/max-element')).status, 200);
  assert.equal((await app.request('POST', '/api/problems/max-element/attempts')).status, 201);
});

test('badly shaped checks in topic.json are reported', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await write(app.root, 'content/dsa/loops/topic.json', { title: 'Loops', order: 1, breadth: ['right-triangle'] });
  const { errors } = await app.getJson('/api/tracks');
  assert.match(errors[0], /dsa\/loops\/topic\.json.*"breadth"/);
});

test('Topic status lists which Checks are passed, and /api/tracks exposes a Problem\'s Batch', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await write(app.root, 'content/dsa/loops/topic.json', {
    title: 'Loop pattern printing', order: 1, requires: [],
    breadth: [{ problem: 'right-triangle', shape: 'triangle' }, { problem: 'diamond', shape: 'symmetric' }],
    depth: [{ id: 'why-nested', question: 'Why?' }, { id: 'edge', question: 'n = 0?' }],
  });
  await write(app.root, 'content/dsa/loops/problems/diamond.json', { title: 'Diamond', kind: 'code', statement: 'x', batch: '2026-W50' });
  await write(app.root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['diamond', 'gone'], depthPassed: ['edge'] } } });
  const { topics } = await app.getJson('/api/progress');
  assert.deepEqual(topics.loops.breadthPassed, ['diamond']);
  assert.deepEqual(topics.loops.depthPassed, ['edge']);
  const { tracks } = await app.getJson('/api/tracks');
  const problems = tracks[0].topics[0].problems;
  assert.equal(problems.find((p) => p.id === 'diamond').batch, '2026-W50');
  assert.equal('batch' in problems.find((p) => p.id === 'right-triangle'), false);
});

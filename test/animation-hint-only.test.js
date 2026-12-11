import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { startServer } from './harness.js';

const script = {
  title: 'Nested loops', block: 'array',
  steps: [{ array: [1, 2, 3], pointers: { i: 0 }, highlight: [0], caption: 'Row 1 prints one star.' }],
};

const withKey = (env = 'SARVAM_API_KEY=test-only-sarvam-key\nNVIDIA_API_KEY=test-only-nvidia-key\n') => ({
  setup: (root) => writeFile(join(root, '.env'), env),
});

async function animateApp(t) {
  const calls = [];
  const app = await startServer({
    ...withKey(),
    askFetch: async (url, options) => {
      calls.push(JSON.parse(options.body));
      return Response.json({ choices: [{ message: { content: JSON.stringify(script) } }] });
    },
  });
  t.after(app.close);
  return { app, calls };
}

const animate = (app, problemId) => app.post('/api/ask/animate', { request: 'animate nested loops', problemId, regenerate: true });

test('while the Solution is missing an Animation gets the Topic, not the Problem', async (t) => {
  const { app, calls } = await animateApp(t);
  const attempt = await (await app.post('/api/problems/right-triangle/attempts')).json();
  await app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, { firstIdea: 'Use a loop for each row.' });
  // Hint-only twice: with an open Attempt, and after it closes without a Wrong Path.
  for (const close of [false, true]) {
    if (close) await app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, { status: 'closed' });
    const res = await animate(app, 'right-triangle');
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).animation, script);
    const sent = JSON.stringify(calls.at(-1).messages);
    assert.match(sent, /Loop pattern printing/);
    assert.doesNotMatch(sent, /Right triangle of stars|right triangle of n rows|Two nested loops/);
    assert.match(calls.at(-1).messages[0].content, /never use the Problem's input/i);
  }
});

test('once the Solution unlocks an Animation may use the Problem and its input', async (t) => {
  const { app, calls } = await animateApp(t);
  const attempt = await (await app.post('/api/problems/right-triangle/attempts')).json();
  await app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, {
    firstIdea: 'Use a loop for each row.', status: 'closed',
    wrongPaths: [{ description: 'Print a square', whyItFails: 'Rows must grow' }],
  });
  assert.equal((await animate(app, 'right-triangle')).status, 200);
  const system = calls.at(-1).messages[0].content;
  assert.match(system, /Right triangle of stars/);
  assert.match(system, /right triangle of n rows/);
  assert.match(system, /may use the Problem's own input/i);
  assert.doesNotMatch(system, /never use the Problem's input/i);
  assert.doesNotMatch(system, /Two nested loops/);
  // A new open Attempt is hint-only again: the solved Animation is not replayed from the Topic's file.
  const next = await (await app.post('/api/problems/right-triangle/attempts')).json();
  await app.request('PATCH', `/api/problems/right-triangle/attempts/${next.id}`, { firstIdea: 'Loop rows.' });
  const res = await app.post('/api/ask/animate', { request: 'animate nested loops', problemId: 'right-triangle' });
  assert.deepEqual((await res.json()).animation, script);
  assert.equal(calls.length, 2);
  assert.doesNotMatch(JSON.stringify(calls.at(-1).messages), /right triangle of n rows/);
});

test('Animations without a Problem get no Problem rule', async (t) => {
  const { app, calls } = await animateApp(t);
  assert.equal((await app.post('/api/ask/animate', { request: 'animate nested loops' })).status, 200);
  assert.doesNotMatch(calls.at(-1).messages[0].content, /Problem/);
});

test('the First Idea and unlock guards apply to Animations as to Ask', async (t) => {
  const { app, calls } = await animateApp(t);
  const file = join(app.root, 'content/dsa/arrays/problems/array-task.json');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ title: 'Array', kind: 'code', statement: 'x' }));
  assert.equal((await animate(app, 'array-task')).status, 403);
  assert.equal((await animate(app, 'missing')).status, 404);
  for (const problemId of ['../outside', 7]) assert.equal((await animate(app, problemId)).status, 400);
  await app.post('/api/problems/right-triangle/attempts');
  const res = await animate(app, 'right-triangle');
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /First Idea/);
  assert.equal(calls.length, 0);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

// Saved Animations (#69): data/animations/<topic id or concept slug>.json, reused without a model call.
const withKey = (env) => ({ setup: (root) => writeFile(join(root, '.env'), env) });
const script = (title, found = 7) => ({
  title,
  block: 'array',
  steps: [
    { array: [1, 3, 5, 7, 9], pointers: { lo: 0, hi: 4, mid: 2 }, highlight: [2], caption: `5 < ${found}, so search right.` },
    { array: [1, 3, 5, 7, 9], pointers: { lo: 3, hi: 4, mid: 3 }, highlight: [3], caption: 'Found it.' },
  ],
});
const animateWith = (replies, env = 'SARVAM_API_KEY=test-only-sarvam-key\nNVIDIA_API_KEY=test-only-nvidia-key\n') => {
  const calls = [];
  return {
    calls,
    options: {
      ...withKey(env),
      askFetch: async (url, options) => {
        calls.push({ url, ...options, body: JSON.parse(options.body) });
        const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
        return Response.json({ choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }] });
      },
    },
  };
};
const saved = async (root, name) => JSON.parse(await readFile(join(root, 'data', 'animations', `${name}.json`), 'utf8'));

test('a free-form Animation is saved under a concept slug and replayed without a model call', async (t) => {
  const { calls, options } = animateWith([script('Binary search')]);
  const app = await startServer(options);
  t.after(app.close);
  const first = await (await app.post('/api/ask/animate', { request: 'Animate  Binary Search!' })).json();
  assert.deepEqual(first, { enabled: true, animation: script('Binary search') });
  assert.deepEqual(await saved(app.root, 'binary-search'), script('Binary search'));

  const again = await (await app.post('/api/ask/animate', { request: 'animate binary search' })).json();
  assert.deepEqual(again, { enabled: true, animation: script('Binary search') });
  assert.equal(calls.length, 1);
});

test('a request that names a Topic is saved under that Topic id, by id or by title', async (t) => {
  const { calls, options } = animateWith([script('Loops'), script('Arrays')]);
  const app = await startServer(options);
  t.after(app.close);
  await app.post('/api/ask/animate', { request: 'Animate loops' });
  assert.deepEqual(await saved(app.root, 'loops'), script('Loops'));
  const reused = await (await app.post('/api/ask/animate', { request: 'animate Loop pattern printing' })).json();
  assert.deepEqual(reused.animation, script('Loops'));
  assert.equal(calls.length, 1);

  await app.post('/api/ask/animate', { request: 'animate arrays' });
  assert.deepEqual(await saved(app.root, 'arrays'), script('Arrays'));
  assert.deepEqual((await readdir(join(app.root, 'data', 'animations'))).sort(), ['arrays.json', 'loops.json']);
});

test('inside a Problem the key follows the request, not the Problem\'s Topic', async (t) => {
  const { calls, options } = animateWith([script('Loops'), script('Closures')]);
  const app = await startServer(options);
  t.after(app.close);
  await app.post('/api/ask/animate', { request: 'animate loops' });
  const res = await (await app.post('/api/ask/animate', { request: 'animate closures', problemId: 'right-triangle' })).json();
  assert.deepEqual(res.animation, script('Closures'));
  assert.equal(calls.length, 2);
  assert.deepEqual(await saved(app.root, 'loops'), script('Loops'));
  assert.deepEqual(await saved(app.root, 'closures'), script('Closures'));
});

test('a solved Problem\'s Animation is saved under the requested key plus the Problem id', async (t) => {
  const { options } = animateWith([script('Loops')]);
  const app = await startServer(options);
  t.after(app.close);
  const attempt = await (await app.post('/api/problems/right-triangle/attempts')).json();
  await app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, {
    firstIdea: 'Use a loop for each row.', status: 'closed',
    wrongPaths: [{ description: 'Print a square', whyItFails: 'Rows must grow' }],
  });
  await app.post('/api/ask/animate', { request: 'animate loops', problemId: 'right-triangle' });
  assert.deepEqual(await readdir(join(app.root, 'data', 'animations')), ['loops--right-triangle.json']);
});

test('regenerate calls the model again and overwrites the saved Animation', async (t) => {
  const { calls, options } = animateWith([script('First'), script('Second')]);
  const app = await startServer(options);
  t.after(app.close);
  await app.post('/api/ask/animate', { request: 'animate binary search' });
  const res = await (await app.post('/api/ask/animate', { request: 'animate binary search', regenerate: true })).json();
  assert.deepEqual(res.animation, script('Second'));
  assert.equal(calls.length, 2);
  assert.deepEqual(await saved(app.root, 'binary-search'), script('Second'));
});

test('a refused regenerate keeps the saved Animation', async (t) => {
  const { calls, options } = animateWith([script('First'), 'not json']);
  const app = await startServer(options);
  t.after(app.close);
  await app.post('/api/ask/animate', { request: 'animate binary search' });
  const res = await (await app.post('/api/ask/animate', { request: 'animate binary search', regenerate: true })).json();
  assert.equal(res.animation, null);
  assert.equal(calls.length, 3);
  assert.deepEqual(await saved(app.root, 'binary-search'), script('First'));
});

test('bad Problem ids are refused before any model call', async (t) => {
  const app = await startServer({ ...animateWith([]).options, askFetch: () => assert.fail('No provider call') });
  t.after(app.close);
  for (const [body, status] of [
    [{ request: 'x', problemId: '../outside' }, 400], [{ request: 'x', problemId: 'missing' }, 404],
    [{ request: 'x', regenerate: 'yes' }, 400],
  ]) {
    assert.equal((await app.post('/api/ask/animate', body)).status, status, JSON.stringify(body));
  }
});

test('a request with no Latin letters still gets a stable file name', async (t) => {
  const { calls, options } = animateWith([script('Binary search')]);
  const app = await startServer(options);
  t.after(app.close);
  await app.post('/api/ask/animate', { request: 'बाइनरी सर्च' });
  await app.post('/api/ask/animate', { request: 'बाइनरी सर्च' });
  assert.equal(calls.length, 1);
  const [file] = await readdir(join(app.root, 'data', 'animations'));
  assert.match(file, /^concept-[0-9a-f]{12}\.json$/);
});

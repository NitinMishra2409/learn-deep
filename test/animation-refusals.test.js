import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

const binarySearch = {
  title: 'Binary search for 7',
  block: 'array',
  steps: [
    { array: [1, 3, 5, 7, 9], pointers: { lo: 0, hi: 4, mid: 2 }, highlight: [2], caption: '5 < 7, so search right.' },
    { array: [1, 3, 5, 7, 9], pointers: { lo: 3, hi: 4, mid: 3 }, highlight: [3], caption: 'Found 7.' },
  ],
};

const startWith = (replies) => startServer({
  setup: (root) => writeFile(join(root, '.env'), 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-nvidia-key\n'),
  now: () => new Date('2026-12-12T09:00:00Z'),
  askFetch: async () => {
    const reply = replies.shift() ?? 'test-only-nvidia-key leaked';
    return Response.json({ choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }] });
  },
});

async function refusals(root) {
  const dir = join(root, 'data', 'animation-refusals');
  let files;
  try {
    files = await readdir(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(join(dir, f), 'utf8'))));
}

test('an unknown block writes one refusal entry', async (t) => {
  const app = await startWith([{ title: 'Closures', block: 'video', steps: [{ caption: 'x' }] }]);
  t.after(app.close);
  await app.post('/api/ask/animate', { request: 'animate closures' });
  assert.deepEqual(await refusals(app.root), [
    { timestamp: '2026-12-12T09:00:00.000Z', request: 'animate closures', problemId: null, reason: 'unknown-block' },
  ]);
});

test('a step script that fails its check twice writes one refusal entry, without the model reply', async (t) => {
  const app = await startWith(['test-only-nvidia-key not json', 'test-only-nvidia-key still not json']);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate binary search' });
  assert.equal((await res.json()).animation, null);
  const entries = await refusals(app.root);
  assert.deepEqual(entries, [
    { timestamp: '2026-12-12T09:00:00.000Z', request: 'animate binary search', problemId: null, reason: 'failed-check' },
  ]);
});

test('a successful Animation writes no refusal entry', async (t) => {
  const app = await startWith([binarySearch]);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate binary search' });
  assert.deepEqual((await res.json()).animation, binarySearch);
  assert.deepEqual(await refusals(app.root), []);
});

test('a provider failure writes no refusal entry', async (t) => {
  const app = await startServer({
    setup: (root) => writeFile(join(root, '.env'), 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-nvidia-key\n'),
    askFetch: async () => new Response('test-only-nvidia-key rejected', { status: 401 }),
  });
  t.after(app.close);
  assert.equal((await app.post('/api/ask/animate', { request: 'animate binary search' })).status, 502);
  assert.deepEqual(await refusals(app.root), []);
});

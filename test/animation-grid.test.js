import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

const animateWith = (replies) => {
  const calls = [];
  return {
    calls,
    options: {
      setup: (root) => writeFile(join(root, '.env'), 'SARVAM_API_KEY=test-only-sarvam-key\nNVIDIA_API_KEY=test-only-nvidia-key\n'),
      askFetch: async (url, options) => {
        calls.push({ url, ...options, body: JSON.parse(options.body) });
        const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
        return Response.json({ choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }] });
      },
    },
  };
};

const lcs = {
  title: 'LCS of "AB" and "B"',
  block: 'grid',
  steps: [
    { grid: [[0, 0], [0, null], [0, null]], pointers: { cell: [1, 1] }, highlight: [[0, 0]], caption: 'A is not B: copy the best neighbour, 0.' },
    { grid: [[0, 0], [0, 0], [0, 1]], pointers: { cell: [2, 1] }, highlight: [[1, 0], [2, 1]], caption: 'B equals B: diagonal plus one gives 1.' },
  ],
};

test('a grid step script comes back drawable, and the prompt tells the model about the grid block', async (t) => {
  const { calls, options } = animateWith([lcs]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate the LCS DP table' });
  assert.deepEqual(await res.json(), { enabled: true, animation: lcs });
  assert.match(calls[0].body.messages[0].content, /"block": "grid"/);
});

test('a malformed grid script is retried once, then the answer is "can\'t animate this yet"', async (t) => {
  const broken = (change) => { const s = structuredClone(lcs); change(s.steps); return s; };
  for (const script of [
    broken((steps) => { steps[0].grid = [[0, 0], [0]]; }), // ragged rows
    broken((steps) => { steps[1].grid = [[0, 0, 0], [0, 0, 0], [0, 1, 0]]; }), // shape changes between steps
    broken((steps) => { steps[0].grid = []; }),
    broken((steps) => { steps[0].grid[0][0] = { x: 1 }; }), // a cell that is not a number, short text or empty
    broken((steps) => { steps[0].pointers.cell = [3, 0]; }), // row out of range
    broken((steps) => { steps[1].highlight = [[0, 2]]; }), // column out of range
    broken((steps) => { steps[1].highlight = [1]; }),
    broken((steps) => { delete steps[0].pointers; }),
  ]) {
    const { calls, options } = animateWith([script]);
    const app = await startServer(options);
    t.after(app.close);
    const res = await app.post('/api/ask/animate', { request: 'animate the LCS DP table' });
    assert.deepEqual(await res.json(), { enabled: true, animation: null, message: "Can't animate this yet." });
    assert.equal(calls.length, 2);
  }
  const { calls, options } = animateWith([broken((steps) => { steps[0].pointers.cell = [3, 0]; }), lcs]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate the LCS DP table' });
  assert.deepEqual((await res.json()).animation, lcs);
  assert.match(calls[1].body.messages.at(-1).content, /pointer "cell"/);
});

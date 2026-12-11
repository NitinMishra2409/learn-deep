import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

const withKey = (env) => ({ setup: (root) => writeFile(join(root, '.env'), env) });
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

const bstInsert = {
  title: 'Insert 6 into a BST',
  block: 'tree',
  steps: [
    { root: 'a', nodes: { a: { value: 8, left: 'b' }, b: { value: 3, right: 'c' }, c: { value: 5 } }, highlight: ['a'], caption: '6 < 8, so go left.' },
    { root: 'a', nodes: { a: { value: 8, left: 'b' }, b: { value: 3, right: 'c' }, c: { value: 5 } }, highlight: ['b'], caption: '6 > 3, so go right.' },
    { root: 'a', nodes: { a: { value: 8, left: 'b' }, b: { value: 3, right: 'c' }, c: { value: 5, right: 'd' }, d: { value: 6 } }, highlight: ['d'], caption: '6 > 5, so it becomes the right child of 5.' },
  ],
};
// What the client gets: missing children become null.
const drawn = structuredClone(bstInsert);
for (const step of drawn.steps) for (const node of Object.values(step.nodes)) Object.assign(node, { left: node.left ?? null, right: node.right ?? null });

test('a tree step script comes back checked, and the prompt tells the model about the tree block', async (t) => {
  const { calls, options } = animateWith([bstInsert]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate BST insert' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { enabled: true, animation: drawn });
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.messages[0].content, /"block": "tree"/);
});

test('fib recursion trees with string labels are drawable', async (t) => {
  const fib = {
    title: 'fib(2)',
    block: 'tree',
    steps: [
      { root: 'r', nodes: { r: { value: 'fib(2)' } }, highlight: [], caption: 'Call fib(2).' },
      { root: 'r', nodes: { r: { value: 'fib(2)', left: 'x', right: 'y' }, x: { value: 'fib(1)' }, y: { value: 'fib(0)' } }, highlight: ['x', 'y'], caption: 'It calls fib(1) and fib(0).' },
    ],
  };
  const { options } = animateWith([fib]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate the recursion tree of fib(2)' });
  assert.equal((await res.json()).animation.steps[1].nodes.r.right, 'y');
});

test('a broken tree script is retried once, then the answer is "can\'t animate this yet"', async (t) => {
  const breaks = {
    'missing root': (s) => { s.steps[0].root = 'z'; },
    'child out of range': (s) => { s.steps[0].nodes.b.left = 'z'; },
    'highlight out of range': (s) => { s.steps[1].highlight = ['z']; },
    'cycle': (s) => { s.steps[0].nodes.c.left = 'a'; },
    'shared child': (s) => { s.steps[0].nodes.a.right = 'c'; },
    'orphan node': (s) => { s.steps[0].nodes.e = { value: 1 }; },
    'bad value': (s) => { s.steps[0].nodes.c.value = { n: 5 }; },
    'no nodes': (s) => { s.steps[0].nodes = {}; },
    // Structure changing illegally: node "c" leaves the tree, then its id comes back.
    'id reused after removal': (s) => {
      s.steps[1].nodes = { a: { value: 8, left: 'b' }, b: { value: 3 } };
    },
  };
  for (const [name, breakIt] of Object.entries(breaks)) {
    const broken = structuredClone(bstInsert);
    breakIt(broken);
    const { calls, options } = animateWith([broken]);
    const app = await startServer(options);
    t.after(app.close);
    const res = await app.post('/api/ask/animate', { request: 'animate BST insert' });
    assert.deepEqual(await res.json(), { enabled: true, animation: null, message: "Can't animate this yet." }, name);
    assert.equal(calls.length, 2, name);
  }
});

test('a broken tree script is fixed on the retry with the problem fed back', async (t) => {
  const broken = structuredClone(bstInsert);
  broken.steps[0].nodes.b.left = 'z';
  const { calls, options } = animateWith([broken, bstInsert]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate BST insert' });
  assert.deepEqual((await res.json()).animation, drawn);
  assert.match(calls[1].body.messages.at(-1).content, /"z"/);
});

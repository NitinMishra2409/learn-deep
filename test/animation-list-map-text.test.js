import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

// Linked list, hash map and text blocks (#76) through the Animate HTTP API with a fake NVIDIA.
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
const animate = async (t, replies) => {
  const { calls, options } = animateWith(replies);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate it' });
  return { calls, body: await res.json() };
};
const refused = { enabled: true, animation: null, message: "Can't animate this yet." };

const nodes = [{ id: 'a', value: 1 }, { id: 'b', value: 2 }, { id: 'c', value: 3 }];
const reverseList = {
  title: 'Reverse a linked list',
  block: 'linked-list',
  steps: [
    { nodes, next: { a: 'b', b: 'c', c: null }, pointers: { head: 'a', prev: null, curr: 'a' }, highlight: ['a'], caption: 'Start at the head.' },
    { nodes, next: { a: null, b: 'c', c: null }, pointers: { prev: 'a', curr: 'b' }, highlight: ['a'], caption: 'Point a back to null.' },
    { nodes, next: { a: null, b: 'a', c: 'b' }, pointers: { head: 'c' }, highlight: [], caption: 'c is the new head.' },
  ],
};

test('a linked list script comes back checked, and the prompt describes the block', async (t) => {
  const { calls, body } = await animate(t, [reverseList]);
  assert.deepEqual(body, { enabled: true, animation: reverseList });
  assert.match(calls[0].body.messages[0].content, /"block": "linked-list"/);
});

test('a broken linked list script is retried once, then refused', async (t) => {
  const broken = (edit) => {
    const script = structuredClone(reverseList);
    edit(script.steps);
    return script;
  };
  for (const script of [
    broken((s) => { s[1].next.b = 'z'; }),
    broken((s) => { s[0].pointers.curr = 'z'; }),
    broken((s) => { s[2].highlight = ['q']; }),
    broken((s) => { s[1].nodes = [...nodes, { id: 'd', value: 4 }]; }),
    broken((s) => { s[2].nodes = [{ id: 'a', value: 9 }, nodes[1], nodes[2]]; }),
    broken((s) => { s[0].nodes = [nodes[0], nodes[0]]; }),
    broken((s) => { delete s[0].next; }),
  ]) {
    const { calls, body } = await animate(t, [script]);
    assert.deepEqual(body, refused);
    assert.equal(calls.length, 2);
  }
});

const collision = {
  title: 'A hash map collision',
  block: 'hash-map',
  steps: [
    { buckets: [['apple'], [], ['kiwi']], highlight: [], caption: 'Three buckets, two keys.' },
    { buckets: [['apple', 'plum'], [], ['kiwi']], highlight: [0], caption: 'plum hashes to 0 too, so it joins the chain.' },
  ],
};

test('a hash map script comes back checked, and the prompt describes the block', async (t) => {
  const { calls, body } = await animate(t, [collision]);
  assert.deepEqual(body, { enabled: true, animation: collision });
  assert.match(calls[0].body.messages[0].content, /"block": "hash-map"/);
});

test('a broken hash map script is retried once, then refused', async (t) => {
  const broken = (edit) => {
    const script = structuredClone(collision);
    edit(script.steps);
    return script;
  };
  for (const script of [
    broken((s) => { s[1].highlight = [3]; }),
    broken((s) => { s[1].buckets.push([]); }),
    broken((s) => { s[0].buckets = [['apple']]; s[1].buckets = [['apple']]; }),
    broken((s) => { s[0].buckets[1] = 'pear'; }),
    broken((s) => { s[0].buckets[1] = [{ key: 'pear' }]; }),
  ]) {
    const { calls, body } = await animate(t, [script]);
    assert.deepEqual(body, refused);
    assert.equal(calls.length, 2);
  }
});

const congruence = {
  title: 'Solve 3x ≡ 4 (mod 7)',
  block: 'text',
  steps: [
    { lines: ['3x ≡ 4 (mod 7)'], highlight: [0], caption: 'We need the inverse of 3 mod 7.' },
    { lines: ['3x ≡ 4 (mod 7)', '3 · 5 = 15 ≡ 1 (mod 7)'], highlight: [1], caption: '5 is the inverse of 3.' },
    { lines: ['3x ≡ 4 (mod 7)', 'x ≡ 4 · 5 = 20 ≡ 6 (mod 7)'], highlight: [1], caption: 'Multiply both sides by 5.' },
  ],
};

test('a free text/equation script comes back checked, and the prompt describes the block', async (t) => {
  const { calls, body } = await animate(t, [congruence]);
  assert.deepEqual(body, { enabled: true, animation: congruence });
  assert.match(calls[0].body.messages[0].content, /"block": "text"/);
});

test('a broken free text/equation script is retried once, then refused', async (t) => {
  const broken = (edit) => {
    const script = structuredClone(congruence);
    edit(script.steps);
    return script;
  };
  for (const script of [
    broken((s) => { s[1].highlight = [2]; }),
    broken((s) => { s[0].lines = []; }),
    broken((s) => { s[0].lines = [42]; }),
    broken((s) => { s[2].lines = ['x'.repeat(121)]; }),
    broken((s) => { s[2].lines = Array(9).fill('x'); }),
  ]) {
    const { calls, body } = await animate(t, [script]);
    assert.deepEqual(body, refused);
    assert.equal(calls.length, 2);
  }
});

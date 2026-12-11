import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

// The "stack" block: stacks/queues of scope boxes (call stack, event loop, closures).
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

const lanes = (stack) => [{ name: 'Call stack', kind: 'stack', items: stack }];
const closure = {
  title: 'A closure keeps its scope alive',
  block: 'stack',
  steps: [
    {
      lanes: lanes(['global', 'makeCounter']),
      boxes: { global: { label: 'Global', vars: {} }, makeCounter: { label: 'makeCounter()', vars: { count: 0 }, parent: 'global' } },
      highlight: ['makeCounter'],
      caption: 'makeCounter runs and creates count.',
    },
    {
      lanes: lanes(['global']),
      boxes: { global: { label: 'Global', vars: { counter: 'fn' } }, makeCounter: { label: 'makeCounter()', vars: { count: 0 }, parent: 'global' } },
      highlight: ['makeCounter'],
      caption: 'makeCounter returns, but its scope lives on.',
    },
    {
      lanes: lanes(['global', 'counter']),
      boxes: {
        global: { label: 'Global', vars: { counter: 'fn' } },
        makeCounter: { label: 'makeCounter()', vars: { count: 1 }, parent: 'global' },
        counter: { label: 'counter()', vars: {}, parent: 'makeCounter' },
      },
      highlight: ['counter', 'makeCounter'],
      caption: 'counter() reaches count through its parent scope.',
    },
  ],
};

test('a valid stack/scope script is returned checked, and the prompt tells the model about the block', async (t) => {
  const { calls, options } = animateWith([closure]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate closures' });
  assert.deepEqual(await res.json(), { enabled: true, animation: closure });
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.messages[0].content, /"block": "stack"/);
  assert.match(calls[0].body.messages[0].content, /at most 12 boxes/);
});

test('only drawn fields reach the client', async (t) => {
  const extra = structuredClone(closure);
  extra.steps[0].note = 'model chatter';
  extra.steps[0].boxes.global.colour = 'red';
  const { options } = animateWith([extra]);
  const app = await startServer(options);
  t.after(app.close);
  assert.deepEqual((await (await app.post('/api/ask/animate', { request: 'animate closures' })).json()).animation, closure);
});

const broken = (edit) => {
  const script = structuredClone(closure);
  edit(script.steps);
  return script;
};

test('malformed stack scripts are retried once, then refused', async (t) => {
  const cases = {
    'unknown box in a lane': broken((s) => { s[0].lanes[0].items.push('ghost'); }),
    'unknown highlight': broken((s) => { s[1].highlight = ['ghost']; }),
    'unknown parent': broken((s) => { s[0].boxes.makeCounter.parent = 'ghost'; }),
    'own parent': broken((s) => { s[0].boxes.global.parent = 'global'; }),
    'parent cycle': broken((s) => { s[0].boxes.global.parent = 'makeCounter'; }),
    'box in a lane twice': broken((s) => { s[0].lanes[0].items = ['global', 'global']; }),
    'lane renamed between steps': broken((s) => { s[1].lanes[0].name = 'Stack'; }),
    'lane kind changed': broken((s) => { s[1].lanes[0].kind = 'queue'; }),
    'two frames pushed at once': broken((s) => { s[1].lanes = lanes(['global']); s[2].lanes = lanes(['global', 'makeCounter', 'counter']); }),
    'stack popped from the bottom': broken((s) => { s[1].lanes = lanes(['makeCounter']); }),
    'no lanes': broken((s) => { s[0].lanes = []; }),
    'vars not an object': broken((s) => { s[0].boxes.global.vars = 'none'; }),
  };
  for (const [what, script] of Object.entries(cases)) {
    const { calls, options } = animateWith([script]);
    const app = await startServer(options);
    t.after(app.close);
    const res = await app.post('/api/ask/animate', { request: 'animate closures' });
    assert.deepEqual(await res.json(), { enabled: true, animation: null, message: "Can't animate this yet." }, what);
    assert.equal(calls.length, 2, what);
  }
});

test('a queue only takes from the front and adds at the back; the retry gets the reason', async (t) => {
  const box = (label) => ({ label, vars: {} });
  const step = (queue, caption) => ({
    lanes: [{ name: 'Call stack', kind: 'stack', items: [] }, { name: 'Task queue', kind: 'queue', items: queue }],
    boxes: { a: box('timeout A'), b: box('timeout B') },
    highlight: [],
    caption,
  });
  const good = { title: 'Event loop', block: 'stack', steps: [step(['a', 'b'], 'Two tasks wait.'), step(['b'], 'A leaves the front.')] };
  const bad = { ...good, steps: [good.steps[0], step(['a'], 'B leaves from the back.')] };
  const { calls, options } = animateWith([bad, good]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate the event loop' });
  assert.deepEqual((await res.json()).animation, good);
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.messages.at(-1).content, /Task queue/);
});

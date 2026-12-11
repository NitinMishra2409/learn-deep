import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

// The "graph" building block (BFS, DFS, git commit histories) through the Ask HTTP API.
const bfs = {
  title: 'BFS from A',
  block: 'graph',
  steps: [
    { directed: false, nodes: ['A', 'B', 'C', 'D'], edges: [['A', 'B'], ['A', 'C'], ['B', 'D']], pointers: { current: 'A' }, highlight: ['A'], caption: 'Start at A.' },
    { directed: false, nodes: ['A', 'B', 'C', 'D'], edges: [['A', 'B'], ['A', 'C'], ['B', 'D']], pointers: { current: 'B' }, highlight: ['A', 'B', 'C'], caption: 'Visit the neighbours of A.' },
  ],
};
const rebase = {
  title: 'git rebase main',
  block: 'graph',
  steps: [
    { directed: true, nodes: ['c1', 'c2', 'f1'], edges: [['c2', 'c1'], ['f1', 'c1']], pointers: { main: 'c2', feature: 'f1' }, highlight: [], caption: 'feature branched from c1.' },
    { directed: true, nodes: ['c1', 'c2', 'f1', "f1'"], edges: [['c2', 'c1'], ['f1', 'c1'], ["f1'", 'c2']], pointers: { main: 'c2', feature: "f1'" }, highlight: ["f1'"], caption: 'Rebase copies f1 onto c2.' },
  ],
};

const animateWith = (replies) => {
  const calls = [];
  return {
    calls,
    options: {
      setup: (root) => writeFile(join(root, '.env'), 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-nvidia-key\n'),
      askFetch: async (url, options) => {
        calls.push({ url, ...options, body: JSON.parse(options.body) });
        const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
        return Response.json({ choices: [{ message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }] });
      },
    },
  };
};

test('a valid graph step script is returned, and the prompt teaches the graph block', async (t) => {
  for (const script of [bfs, rebase]) {
    const { calls, options } = animateWith([script]);
    const app = await startServer(options);
    t.after(app.close);
    const res = await app.post('/api/ask/animate', { request: `animate ${script.title}` });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { enabled: true, animation: script });
    assert.equal(calls.length, 1);
    assert.match(calls[0].body.messages[0].content, /"block": "graph"/);
  }
});

test('a graph may start from one node, as the prompt says', async (t) => {
  const first = { title: 'First commit', block: 'graph', steps: [{ directed: true, nodes: ['c1'], edges: [], pointers: { main: 'c1' }, highlight: [], caption: 'One commit.' }] };
  const { calls, options } = animateWith([first]);
  const app = await startServer(options);
  t.after(app.close);
  assert.deepEqual((await (await app.post('/api/ask/animate', { request: 'animate a first commit' })).json()).animation, first);
  assert.match(calls[0].body.messages[0].content, /"nodes" lists 1 to 12/);
});

test('only the fields the player draws reach the client', async (t) => {
  const extra = structuredClone(bfs);
  extra.steps[0].secret = 'the answer';
  const { options } = animateWith([extra]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate bfs' });
  assert.deepEqual((await res.json()).animation, bfs);
});

test('a broken graph step script is retried once, then the answer is "can\'t animate this yet"', async (t) => {
  const broken = [];
  const edit = (fn) => { const s = structuredClone(bfs); fn(s.steps); broken.push(s); };
  edit((s) => { s[0].edges.push(['A', 'Z']); }); // edge to a node that doesn't exist
  edit((s) => { s[1].highlight = ['Q']; }); // highlight out of range
  edit((s) => { s[0].pointers.current = 'Z'; }); // pointer out of range
  edit((s) => { s[1].nodes = ['A', 'B', 'C']; s[1].edges = [['A', 'B'], ['A', 'C']]; }); // a node disappears
  edit((s) => { s[1].directed = true; }); // directed flips between steps
  edit((s) => { s[0].nodes = ['A', 'A', 'C', 'D']; }); // duplicate node ids
  edit((s) => { s[0].nodes = []; }); // no nodes
  edit((s) => { s[0].edges = [['A']]; }); // malformed edge
  edit((s) => { delete s[0].directed; }); // missing directed
  edit((s) => { s[1].nodes.push(...'EFGHIJKLM'); }); // 13 nodes: the prompt allows 1 to 12
  for (const script of broken) {
    const { calls, options } = animateWith([script]);
    const app = await startServer(options);
    t.after(app.close);
    const res = await app.post('/api/ask/animate', { request: 'animate bfs' });
    assert.deepEqual(await res.json(), { enabled: true, animation: null, message: "Can't animate this yet." }, JSON.stringify(script.steps));
    assert.equal(calls.length, 2);
  }

  const { calls, options } = animateWith([broken[0], bfs]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate bfs' });
  assert.deepEqual((await res.json()).animation, bfs);
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.messages.at(-1).content, /edge/);
});

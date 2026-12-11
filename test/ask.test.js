import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

test('Ask is off without a .env key and the rest of the app works', async (t) => {
  const app = await startServer({ askFetch: () => assert.fail('No provider call without a key') });
  t.after(app.close);
  assert.deepEqual(await app.getJson('/api/ask'), { enabled: false, voice: false, animate: false, exchanges: [] });
  const res = await app.post('/api/ask', { question: 'What is a loop?' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { enabled: false });
  assert.equal((await app.get('/api/tracks')).status, 200);
  assert.equal((await app.get('/api/problems/right-triangle')).status, 200);
});

const withKey = (env = 'SARVAM_API_KEY=test-only-sarvam-key\n') => ({
  setup: (root) => writeFile(join(root, '.env'), env),
});

test('Ask calls Sarvam on the server and saves each exchange for reopening', async (t) => {
  const calls = [];
  const app = await startServer({
    ...withKey(),
    now: () => new Date('2026-12-03T10:00:00Z'),
    askFetch: async (url, options) => {
      calls.push({ url, ...options, body: JSON.parse(options.body) });
      return Response.json({ choices: [{ message: { content: 'A loop repeats a step.' } }] });
    },
  });
  t.after(app.close);
  const res = await app.post('/api/ask', { question: 'What is a loop?', problemId: 'right-triangle' });
  assert.equal(res.status, 200);
  const exchange = {
    timestamp: '2026-12-03T10:00:00.000Z', question: 'What is a loop?',
    answer: 'A loop repeats a step.', attemptOpen: false, problemId: 'right-triangle', attemptId: null,
  };
  assert.deepEqual(await res.json(), { enabled: true, exchange });
  const { enabled, exchanges } = await app.getJson('/api/ask?problemId=right-triangle');
  assert.equal(enabled, true);
  assert.deepEqual(exchanges, [exchange]);
  const [file] = await readdir(join(app.root, 'data/ask'));
  assert.deepEqual(JSON.parse(await readFile(join(app.root, 'data/ask', file), 'utf8')), exchange);
  assert.equal(calls[0].url, 'https://api.sarvam.ai/v2/chat/completions');
  assert.equal(calls[0].headers['api-subscription-key'], 'test-only-sarvam-key');
  assert.equal(calls[0].body.model, 'sarvam-105b');
  assert.deepEqual(calls[0].body.messages.at(-1), { role: 'user', content: 'What is a loop?' });
  assert.doesNotMatch(JSON.stringify(exchanges), /test-only-sarvam-key/);
  assert.equal((await app.get('/.env')).status, 404);
});

test('an open Attempt gets hints only using server state, then full answers after it closes with the solution unlocked', async (t) => {
  const prompts = [];
  const app = await startServer({
    ...withKey(),
    askFetch: async (_, options) => {
      prompts.push(JSON.parse(options.body).messages);
      return Response.json({ choices: [{ message: { content: 'How many stars belong in row 2?' } }] });
    },
  });
  t.after(app.close);
  const attempt = await (await app.post('/api/problems/right-triangle/attempts')).json();
  await app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, { firstIdea: 'Use a loop for each row.' });
  for (const attemptId of [attempt.id, undefined]) {
    const res = await app.post('/api/ask', {
      question: 'Give me the code.', problemId: 'right-triangle', attemptId, attemptOpen: false,
    });
    assert.equal(res.status, 200);
    const { exchange } = await res.json();
    assert.equal(exchange.attemptOpen, true);
    assert.equal(exchange.attemptId, attempt.id);
    assert.match(prompts.at(-1)[0].content, /hints and guiding questions only/i);
    assert.match(prompts.at(-1)[0].content, /never (?:provide )?solutions or code/i);
    assert.match(prompts.at(-1)[0].content, /right triangle of n rows/);
    assert.doesNotMatch(JSON.stringify(prompts.at(-1)), /Two nested loops/);
  }
  await app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, {
    status: 'closed', wrongPaths: [{ description: 'Print a square', whyItFails: 'Rows must grow' }],
  });
  const res = await app.post('/api/ask', {
    question: 'Explain the solution.', problemId: 'right-triangle', attemptId: attempt.id, attemptOpen: true,
  });
  assert.equal((await res.json()).exchange.attemptOpen, false);
  assert.doesNotMatch(prompts.at(-1)[0].content, /hints and guiding questions only/i);
  assert.equal((await app.getJson('/api/ask?problemId=right-triangle')).exchanges.length, 3);
});

test('Claude uses the Messages API and combines text blocks', async (t) => {
  let call;
  const app = await startServer({
    ...withKey('ASK_PROVIDER=claude\nANTHROPIC_API_KEY=test-only-claude-key\n'),
    askFetch: async (url, options) => {
      call = { url, ...options, body: JSON.parse(options.body) };
      return Response.json({ content: [{ type: 'text', text: 'A loop' }, { type: 'text', text: 'repeats.' }] });
    },
  });
  t.after(app.close);
  const res = await app.post('/api/ask', { question: 'What is a loop?' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).exchange.answer, 'A loop\nrepeats.');
  assert.equal(call.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(call.headers['x-api-key'], 'test-only-claude-key');
  assert.ok(call.headers['anthropic-version']);
  assert.equal(call.body.model, 'claude-sonnet-5-5');
  assert.match(call.body.system, /learning tutor/);
  assert.deepEqual(call.body.messages, [{ role: 'user', content: 'What is a loop?' }]);
});

test('NVIDIA uses its OpenAI-compatible endpoint with a Bearer key', async (t) => {
  let call;
  const app = await startServer({
    ...withKey('ASK_PROVIDER=nvidia\nNVIDIA_API_KEY=test-only-nvidia-key\n'),
    askFetch: async (url, options) => {
      call = { url, ...options, body: JSON.parse(options.body) };
      return Response.json({ choices: [{ message: { content: 'A loop repeats.' } }] });
    },
  });
  t.after(app.close);
  const res = await app.post('/api/ask', { question: 'What is a loop?' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).exchange.answer, 'A loop repeats.');
  assert.equal(call.url, 'https://integrate.api.nvidia.com/v1/chat/completions');
  assert.equal(call.headers.Authorization, 'Bearer test-only-nvidia-key');
  assert.equal(call.body.model, 'thinkingmachines/inkling-2-mini');
  assert.equal(call.body.messages[0].role, 'system');
});

test('voice input sends audio to Deepgram on the server and returns only the transcript', async (t) => {
  let call;
  const app = await startServer({
    ...withKey('SARVAM_API_KEY=test-only-sarvam-key\nDEEPGRAM_API_KEY=test-only-deepgram-key\n'),
    askFetch: async (url, options) => {
      call = { url, ...options };
      return Response.json({ results: { channels: [{ alternatives: [{ transcript: 'What is a loop?' }] }] } });
    },
  });
  t.after(app.close);
  assert.equal((await app.getJson('/api/ask')).voice, true);
  const send = (type, body) => fetch(`${app.url}/api/ask/transcribe`, { method: 'POST', headers: { 'Content-Type': type }, body });
  const res = await send('audio/webm', new Uint8Array([1, 2, 3]));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { enabled: true, transcript: 'What is a loop?' });
  assert.match(call.url, /^https:\/\/api\.deepgram\.com\/v1\/listen\?/);
  assert.equal(call.headers.Authorization, 'Token test-only-deepgram-key');
  assert.equal(call.headers['Content-Type'], 'audio/webm');
  assert.deepEqual([...call.body], [1, 2, 3]);
  call = null;
  assert.equal((await send('application/json', '{}')).status, 400);
  assert.equal((await send('audio/webm', new Uint8Array())).status, 400);
  assert.equal(call, null);
});

test('voice input is off without a Deepgram key and hides Deepgram errors', async (t) => {
  const off = await startServer({ ...withKey(), askFetch: () => assert.fail('No Deepgram call without a key') });
  t.after(off.close);
  assert.equal((await off.getJson('/api/ask')).voice, false);
  const offRes = await fetch(`${off.url}/api/ask/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: 'x' });
  assert.deepEqual(await offRes.json(), { enabled: false });
  const failing = await startServer({
    ...withKey('SARVAM_API_KEY=test-only-sarvam-key\nDEEPGRAM_API_KEY=test-only-deepgram-key\n'),
    askFetch: async () => new Response('test-only-deepgram-key rejected', { status: 401 }),
  });
  t.after(failing.close);
  const res = await fetch(`${failing.url}/api/ask/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: 'x' });
  assert.equal(res.status, 502);
  assert.doesNotMatch(await res.text(), /test-only-deepgram-key/);
});

test('invalid Ask input and unknown Attempts are rejected before any provider call', async (t) => {
  const app = await startServer({ ...withKey(), askFetch: () => assert.fail('Invalid input reached provider') });
  t.after(app.close);
  for (const body of [null, [], {}, { question: 4 }, { question: '  ' }, { question: 'x'.repeat(8001) },
    { question: 'Hi', problemId: '../outside' }, { question: 'Hi', attemptId: 'missing' },
    { question: 'Hi', problemId: 'right-triangle', attemptId: 1 }]) {
    const res = await app.request('POST', '/api/ask', body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.ok((await res.json()).error);
  }
  for (const body of [{ question: 'Hi', problemId: 'missing' },
    { question: 'Hi', problemId: 'right-triangle', attemptId: 'missing' }]) {
    assert.equal((await app.post('/api/ask', body)).status, 404);
  }
  const malformed = await fetch(app.url + '/api/ask', { method: 'POST', body: '{' });
  assert.equal(malformed.status, 400);
  const oversized = await fetch(app.url + '/api/ask', { method: 'POST', body: ' '.repeat(40000) });
  assert.equal(oversized.status, 413);
  assert.equal((await app.request('DELETE', '/api/ask')).status, 405);
  assert.deepEqual((await app.getJson('/api/ask')).exchanges, []);
});

test('an unknown Attempt gets 404 before the First Idea guard', async (t) => {
  const app = await startServer({ ...withKey(), askFetch: () => assert.fail('No provider call') });
  t.after(app.close);
  await app.post('/api/problems/right-triangle/attempts');
  const res = await app.post('/api/ask', { question: 'Hi', problemId: 'right-triangle', attemptId: 'missing' });
  assert.equal(res.status, 404);
});

test('provider failures return a safe error without exposing credentials or saving an answer', async (t) => {
  for (const askFetch of [
    async () => { throw new Error('test-only-sarvam-key network failure'); },
    async () => new Response('test-only-sarvam-key rejected', { status: 401 }),
    async () => new Response('invalid JSON'),
    async () => Response.json({ choices: [] }),
    async () => Response.json({ choices: [{ message: { content: '' } }] }),
  ]) {
    const app = await startServer({ ...withKey(), askFetch });
    t.after(app.close);
    const res = await app.post('/api/ask', { question: 'Hello' });
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { error: 'Ask provider is unavailable. Please try again.' });
    assert.deepEqual((await app.getJson('/api/ask')).exchanges, []);
  }
});

test('Ask follows the conversation within an Attempt without reusing earlier full answers', async (t) => {
  const prompts = [];
  const app = await startServer({
    ...withKey(),
    askFetch: async (_, options) => {
      prompts.push(JSON.parse(options.body).messages);
      return Response.json({ choices: [{ message: { content: 'Consider the next row.' } }] });
    },
  });
  t.after(app.close);
  const old = await (await app.post('/api/problems/right-triangle/attempts')).json();
  await app.request('PATCH', `/api/problems/right-triangle/attempts/${old.id}`, {
    firstIdea: 'Use a loop for each row.', status: 'closed',
    wrongPaths: [{ description: 'Print a square', whyItFails: 'Rows must grow' }],
  });
  await app.post('/api/ask', { question: 'Full answer please', problemId: 'right-triangle' });
  assert.match(prompts.at(-1)[0].content, /full answers, solutions and code/);
  const attempt = await (await app.post('/api/problems/right-triangle/attempts')).json();
  await app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, { firstIdea: 'Use a loop for each row.' });
  await app.post('/api/ask', { question: 'First hint?', problemId: 'right-triangle' });
  assert.equal(prompts.at(-1).length, 2);
  await app.post('/api/ask', { question: 'What next?', problemId: 'right-triangle' });
  assert.deepEqual(prompts.at(-1).slice(1), [
    { role: 'user', content: 'First hint?' },
    { role: 'assistant', content: 'Consider the next row.' },
    { role: 'user', content: 'What next?' },
  ]);
});

test('Ask credentials must belong to the selected provider in the root .env', async (t) => {
  const names = ['SARVAM_API_KEY', 'ANTHROPIC_API_KEY', 'NVIDIA_API_KEY', 'ASK_PROVIDER'];
  const previous = names.map((name) => process.env[name]);
  t.after(() => names.forEach((name, i) => {
    if (previous[i] === undefined) delete process.env[name];
    else process.env[name] = previous[i];
  }));
  process.env.SARVAM_API_KEY = 'inherited-test-key';
  process.env.ANTHROPIC_API_KEY = 'inherited-test-key';
  process.env.NVIDIA_API_KEY = 'inherited-test-key';
  process.env.ASK_PROVIDER = 'claude';
  for (const env of [null, '', 'ASK_PROVIDER=claude\nSARVAM_API_KEY=test-only-key\n',
    'ASK_PROVIDER=sarvam\nANTHROPIC_API_KEY=test-only-key\n', 'ASK_PROVIDER=nvidia\nSARVAM_API_KEY=test-only-key\n', 'ASK_PROVIDER=unknown\nSARVAM_API_KEY=test-only-key\n']) {
    const app = await startServer({ ...(env === null ? {} : withKey(env)), askFetch: () => assert.fail('Ask must stay off') });
    t.after(app.close);
    assert.equal((await app.getJson('/api/ask')).enabled, false);
    assert.deepEqual(await (await app.post('/api/ask', { question: 'Hi' })).json(), { enabled: false });
  }
  assert.equal(process.env.SARVAM_API_KEY, 'inherited-test-key');
});

test('concurrent Ask exchanges are all saved and history stays with its Problem', async (t) => {
  const app = await startServer({
    ...withKey(),
    askFetch: async () => Response.json({ choices: [{ message: { content: 'Hello' } }] }),
  });
  t.after(app.close);
  const responses = await Promise.all(['One', 'Two', 'Three'].map((question) => app.post('/api/ask', { question })));
  assert.ok(responses.every((res) => res.status === 200));
  assert.deepEqual((await app.getJson('/api/ask')).exchanges.map((e) => e.question).sort(), ['One', 'Three', 'Two']);
  assert.deepEqual((await app.getJson('/api/ask?problemId=right-triangle')).exchanges, []);
});

// Animations: a step script from NVIDIA, checked against the block's rules (ADR 0003).
const binarySearch = {
  title: 'Binary search for 7',
  block: 'array',
  steps: [
    { array: [1, 3, 5, 7, 9], pointers: { lo: 0, hi: 4, mid: 2 }, highlight: [2], caption: '5 < 7, so search right.' },
    { array: [1, 3, 5, 7, 9], pointers: { lo: 3, hi: 4, mid: 3 }, highlight: [3], caption: 'Found 7.' },
  ],
};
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

test('Animations call NVIDIA laguna-xs whatever the Ask provider, and return a checked step script', async (t) => {
  for (const env of ['SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-nvidia-key\n', 'ASK_PROVIDER=claude\nANTHROPIC_API_KEY=k\nNVIDIA_API_KEY=test-only-nvidia-key\n']) {
    const { calls, options } = animateWith([`Here you go:\n\`\`\`json\n${JSON.stringify(binarySearch)}\n\`\`\``], env);
    const app = await startServer(options);
    t.after(app.close);
    assert.equal((await app.getJson('/api/ask')).animate, true);
    const res = await app.post('/api/ask/animate', { request: 'animate binary search' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { enabled: true, animation: binarySearch });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://integrate.api.nvidia.com/v1/chat/completions');
    assert.equal(calls[0].headers.Authorization, 'Bearer test-only-nvidia-key');
    assert.equal(calls[0].body.model, 'poolside/laguna-xs-2.1');
    assert.deepEqual(calls[0].body.response_format, { type: 'json_object' });
    assert.match(calls[0].body.messages[0].content, /"block": "array"/);
    assert.equal(calls[0].body.messages.at(-1).content, 'animate binary search');
  }
});

test('Animations are off without an NVIDIA key', async (t) => {
  const app = await startServer({ ...withKey(), askFetch: () => assert.fail('No provider call') });
  t.after(app.close);
  assert.equal((await app.getJson('/api/ask')).animate, false);
  const res = await app.post('/api/ask/animate', { request: 'animate binary search' });
  assert.deepEqual(await res.json(), { enabled: false });
});

test('a broken step script is retried once, then the answer is "can\'t animate this yet"', async (t) => {
  const wrongMid = structuredClone(binarySearch);
  wrongMid.steps[0].pointers.mid = 1;
  const outOfRange = structuredClone(binarySearch);
  outOfRange.steps[1].highlight = [5];
  const changedArray = structuredClone(binarySearch);
  changedArray.steps[1].array = [1, 3, 5, 7, 8];
  // The prompt asks for 3 to 12 numbers; the check holds the model to it.
  const sized = (array) => ({ ...binarySearch, steps: [{ array, pointers: {}, highlight: [], caption: 'x' }] });
  for (const broken of ['not json at all', { ...binarySearch, block: [1, 3, 5] }, wrongMid, outOfRange, changedArray, { ...binarySearch, steps: [] },
    sized([1, 2]), sized(Array.from({ length: 13 }, (_, i) => i))]) {
    const { calls, options } = animateWith([broken]);
    const app = await startServer(options);
    t.after(app.close);
    const res = await app.post('/api/ask/animate', { request: 'animate binary search' });
    assert.deepEqual(await res.json(), { enabled: true, animation: null, message: "Can't animate this yet." });
    assert.equal(calls.length, 2);
  }
  const { calls, options } = animateWith([wrongMid, binarySearch]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate binary search' });
  assert.deepEqual((await res.json()).animation, binarySearch);
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.messages.at(-1).content, /mid/);
});

test('an unknown block gets "can\'t animate this yet" without a retry', async (t) => {
  const { calls, options } = animateWith([{ title: 'Closures', block: 'video', steps: [{ caption: 'x' }] }]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate closures' });
  assert.deepEqual(await res.json(), { enabled: true, animation: null, message: "Can't animate this yet." });
  assert.equal(calls.length, 1);
});

test('Animation input is checked and provider failures stay hidden', async (t) => {
  const { options } = animateWith([binarySearch]);
  const app = await startServer(options);
  t.after(app.close);
  for (const body of [{}, { request: '' }, { request: 'x'.repeat(2001) }, { request: 7 }]) {
    assert.equal((await app.post('/api/ask/animate', body)).status, 400);
  }
  for (const askFetch of [
    async () => { throw new Error('test-only-nvidia-key network failure'); },
    async () => new Response('test-only-nvidia-key rejected', { status: 401 }),
  ]) {
    const failing = await startServer({ ...withKey('NVIDIA_API_KEY=test-only-nvidia-key\nSARVAM_API_KEY=k\n'), askFetch });
    t.after(failing.close);
    const res = await failing.post('/api/ask/animate', { request: 'animate binary search' });
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { error: 'Animations are unavailable. Please try again.' });
  }
});

test('a reply that is not valid JSON is retried with a message saying what to fix', async (t) => {
  const { calls, options } = animateWith(['{"title": "x", "vars": {"count": undefined}', binarySearch]);
  const app = await startServer(options);
  t.after(app.close);
  const res = await app.post('/api/ask/animate', { request: 'animate binary search' });
  assert.equal((await res.json()).animation.title, binarySearch.title);
  assert.equal(calls.length, 2);
  assert.match(calls[1].body.messages.at(-1).content, /not valid JSON.*null instead of undefined/);
});

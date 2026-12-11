import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

test('Ask is off without a .env key and the rest of the app works', async (t) => {
  const app = await startServer({ askFetch: () => assert.fail('No provider call without a key') });
  t.after(app.close);
  assert.deepEqual(await app.getJson('/api/ask'), { enabled: false, voice: false, exchanges: [] });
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

test('saving Ask settings turns Ask and voice on without a restart and keeps other .env lines', async (t) => {
  const calls = [];
  const app = await startServer({
    ...withKey('# my notes\nPORT=4000\n\nASK_PROVIDER=sarvam\n'),
    askFetch: async (url, options) => {
      calls.push({ url, headers: options.headers });
      return url.includes('deepgram')
        ? Response.json({ results: { channels: [{ alternatives: [{ transcript: 'Hi' }] }] } })
        : Response.json({ content: [{ type: 'text', text: 'A loop repeats.' }] });
    },
  });
  t.after(app.close);
  assert.deepEqual(await app.getJson('/api/ask/settings'), { provider: 'sarvam', hasKey: false, hasVoiceKey: false, skipped: false });
  const res = await app.request('POST', '/api/ask/settings',
    { provider: 'claude', key: ' test-only-claude-key ', deepgramKey: 'test-only-deepgram-key' });
  assert.equal(res.status, 200);
  const settings = { provider: 'claude', hasKey: true, hasVoiceKey: true, skipped: false };
  assert.deepEqual(await res.json(), settings);
  assert.deepEqual(await app.getJson('/api/ask/settings'), settings);
  const env = await readFile(join(app.root, '.env'), 'utf8');
  assert.match(env, /^# my notes\nPORT=4000\n\n/);
  assert.match(env, /^ASK_PROVIDER=claude$/m);
  assert.doesNotMatch(env, /ASK_PROVIDER=sarvam/);
  assert.match(env, /^ANTHROPIC_API_KEY=test-only-claude-key$/m);
  assert.equal((await stat(join(app.root, '.env'))).mode & 0o777, 0o600);

  const { enabled, voice } = await app.getJson('/api/ask');
  assert.deepEqual({ enabled, voice }, { enabled: true, voice: true });
  assert.equal((await app.post('/api/ask', { question: 'What is a loop?' })).status, 200);
  assert.equal(calls[0].headers['x-api-key'], 'test-only-claude-key');
  const heard = await fetch(`${app.url}/api/ask/transcribe`, { method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: 'x' });
  assert.deepEqual(await heard.json(), { enabled: true, transcript: 'Hi' });
  assert.equal(calls[1].headers.Authorization, 'Token test-only-deepgram-key');
});

test('invalid Ask settings and non-JSON requests are rejected without touching .env', async (t) => {
  const app = await startServer(withKey('PORT=4000\n'));
  t.after(app.close);
  for (const body of [{}, { provider: 'openai', key: 'k' }, { provider: 'sarvam' }, { provider: 'sarvam', key: '  ' },
    { provider: 'sarvam', key: 'a\nb' }, { provider: 'sarvam', key: 7 }, { provider: 'sarvam', key: 'k', deepgramKey: 'a\rb' },
    { provider: 'sarvam', key: 'k', deepgramKey: '' }, { skip: 'yes' }]) {
    const res = await app.request('POST', '/api/ask/settings', body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.ok((await res.json()).error);
  }
  for (const type of [undefined, 'text/plain', 'application/x-www-form-urlencoded']) {
    const res = await fetch(`${app.url}/api/ask/settings`, {
      method: 'POST', headers: type ? { 'Content-Type': type } : {}, body: JSON.stringify({ provider: 'sarvam', key: 'test-only-key' }),
    });
    assert.equal(res.status, 415, String(type));
  }
  assert.equal(await readFile(join(app.root, '.env'), 'utf8'), 'PORT=4000\n');
  assert.equal((await app.getJson('/api/ask')).enabled, false);
  assert.equal((await app.request('DELETE', '/api/ask/settings')).status, 405);
});

test('skipping Ask setup is remembered in data/, and an existing .env key needs no setup', async (t) => {
  const app = await startServer({ askFetch: () => assert.fail('Ask must stay off') });
  t.after(app.close);
  const res = await app.request('POST', '/api/ask/settings', { skip: true });
  assert.deepEqual(await res.json(), { provider: 'sarvam', hasKey: false, hasVoiceKey: false, skipped: true });
  await assert.rejects(readFile(join(app.root, '.env')), { code: 'ENOENT' });
  const restarted = await startServer({ setup: (root) => cp(join(app.root, 'data'), join(root, 'data'), { recursive: true }) });
  t.after(restarted.close);
  assert.equal((await restarted.getJson('/api/ask/settings')).skipped, true);
  assert.equal((await restarted.getJson('/api/ask')).enabled, false);

  const configured = await startServer(withKey());
  t.after(configured.close);
  assert.deepEqual(await configured.getJson('/api/ask/settings'), { provider: 'sarvam', hasKey: true, hasVoiceKey: false, skipped: false });
});

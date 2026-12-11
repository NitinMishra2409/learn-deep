import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { handleFresh } from '../src/fresh.js';
import { handleSessions } from '../src/sessions.js';
import { handleLight } from '../src/light.js';
import { createAsk } from '../src/ask.js';
import { handleRun } from '../src/runner.js';
import { LearnerError, saveAttempt, startAttempt, writeJsonAtomic } from '../src/learner.js';

const now = () => new Date('2026-12-07T09:00:00');

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'learn-deep-review-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(new URL('./fixture', import.meta.url), root, { recursive: true });
  return root;
}

async function write(root, path, value) {
  await mkdir(join(root, path, '..'), { recursive: true });
  await writeFile(join(root, path), JSON.stringify(value));
}

async function request(handler, method, url, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  Object.assign(req, { method, url });
  const response = {
    writeHead(status) { this.status = status; },
    end(text) { this.body = JSON.parse(text); },
  };
  await handler(req, response);
  return response;
}

test('Fresh Problem handler withholds solutions and test cases', async (t) => {
  const root = await fixture(t);
  await write(root, 'content/dsa/loops/topic.json', {
    title: 'Loops', order: 1,
    breadth: [{ problem: 'right-triangle', shape: 'triangle' }],
    depth: [{ id: 'why', question: 'Why loops?' }],
  });
  await write(root, 'data/progress/dsa.json', {
    topics: { loops: { breadthPassed: ['right-triangle'], depthPassed: ['why'] } },
  });
  await write(root, 'content/dsa/loops/problems/fresh.json', {
    title: 'Fresh', kind: 'code', statement: 'New shape', fresh: true,
    solution: 'SECRET', tests: [{ input: 'secret', expected: 'secret', hidden: true }],
  });
  const { status, body } = await request((req, res) => handleFresh(req, res, root), 'GET', '/api/topics/loops/fresh');
  assert.equal(status, 200);
  assert.equal(body.problem.id, 'fresh');
  assert.equal(Object.hasOwn(body.problem, 'solution'), false);
  assert.equal(Object.hasOwn(body.problem, 'tests'), false);
});

for (const kind of ['full', 'light']) {
  test(`${kind} Session starts without a data directory`, async (t) => {
    const root = await fixture(t);
    await rm(join(root, 'data'), { recursive: true });
    await write(root, 'content/dsa/loops/topic.json', {
      title: 'Loops', order: 1, depth: [{ id: 'why', question: 'Why loops?' }],
    });
    const handler = kind === 'full' ? handleSessions : handleLight;
    const { status } = await request((req, res) => handler(req, res, root, now), 'POST',
      kind === 'full' ? '/api/sessions' : '/api/light', { track: 'dsa', kind });
    assert.equal(status, 201);
    const log = JSON.parse(await readFile(join(root, 'data/sessions.json'), 'utf8'));
    assert.equal(log.length, 1);
    assert.equal(log[0].kind, kind);
  });
}

test('Session writes preserve a corrupt log and recover their queue after an error', async (t) => {
  const root = await fixture(t);
  const file = join(root, 'data/sessions.json');
  await writeFile(file, '{broken');
  const start = () => request((req, res) => handleSessions(req, res, root, now), 'POST', '/api/sessions', { track: 'dsa', kind: 'full' });
  await assert.rejects(start, SyntaxError);
  assert.equal(await readFile(file, 'utf8'), '{broken');
  await rm(file);
  // Concurrent starts are serialised and only one unfinished Session may exist.
  const responses = await Promise.all([start(), start(), start()]);
  assert.equal(responses.filter((res) => res.status === 201).length, 1);
  assert.equal(responses.filter((res) => res.status === 409).length, 2);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).length, 1);
});

for (const [name, attemptFields, hintOnly] of [
  ['no Attempt', null, true],
  ['open Attempt with a First Idea', { firstIdea: 'Use loops' }, true],
  ['open solved Attempt with a First Idea', { firstIdea: 'Use loops', solved: true }, true],
  ['closed Attempt missing a First Idea', { status: 'closed', wrongPaths: [{ description: 'Square', whyItFails: 'Wrong shape' }] }, true],
  ['closed Attempt missing Wrong Paths', { status: 'closed', firstIdea: 'Use loops' }, true],
  ['closed Attempt unlocking the solution', { status: 'closed', firstIdea: 'Use loops', wrongPaths: [{ description: 'Square', whyItFails: 'Wrong shape' }] }, false],
  ['closed tutor-solved Attempt', { status: 'closed', solved: true }, false],
]) {
  test(`Ask chooses its prompt for ${name}`, async (t) => {
    const root = await fixture(t);
    await writeFile(join(root, '.env'), 'SARVAM_API_KEY=test-key\n');
    if (attemptFields) {
      const attempt = await startAttempt(join(root, 'data'), 'right-triangle');
      await writeJsonAtomic(join(root, 'data/attempts/right-triangle', `${attempt.id}.json`), { ...attempt, ...attemptFields });
    }
    const calls = [];
    const ask = createAsk(root, { now, askFetch: async (_, options) => {
      calls.push(JSON.parse(options.body));
      return Response.json({ choices: [{ message: { content: 'Tutor answer' } }] });
    } });
    const response = await request(ask, 'POST', '/api/ask', { question: 'Explain', problemId: 'right-triangle', attemptOpen: false });
    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    const system = calls[0].messages[0].content;
    assert.match(system, hintOnly ? /hints and guiding questions only/ : /full answers, solutions and code/);
    assert.match(system, /right triangle of n rows/);
    assert.doesNotMatch(system, /Two nested loops/);
  });
}

for (const firstIdea of ['', ' \n\t ']) {
  test(`Ask refuses an open Attempt with blank First Idea ${JSON.stringify(firstIdea)}`, async (t) => {
    const root = await fixture(t);
    await writeFile(join(root, '.env'), 'SARVAM_API_KEY=test-key\n');
    const attempt = await startAttempt(join(root, 'data'), 'right-triangle');
    await saveAttempt(join(root, 'data'), 'right-triangle', attempt.id, { firstIdea });
    const ask = createAsk(root, { now, askFetch: () => assert.fail('Blank First Idea reached provider') });
    await assert.rejects(request(ask, 'POST', '/api/ask', { question: 'Hint?', problemId: 'right-triangle' }), {
      status: 403, message: 'Write your First Idea first',
    });
  });
}

test('Ask refuses a locked Topic before sending the Problem statement to its provider', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, '.env'), 'SARVAM_API_KEY=test-key\n');
  await write(root, 'content/dsa/arrays/problems/locked.json', {
    title: 'Locked', kind: 'code', statement: 'SECRET LOCKED STATEMENT',
  });
  const ask = createAsk(root, { now, askFetch: () => assert.fail('Locked Problem reached provider') });
  await assert.rejects(request(ask, 'POST', '/api/ask', { question: 'Explain', problemId: 'locked' }),
    (err) => err.status === 403 && /Topic is locked/.test(err.message) && !err.message.includes('SECRET'));
});

test('general Ask questions get full answers even with an open Attempt missing its First Idea', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, '.env'), 'SARVAM_API_KEY=test-key\n');
  await startAttempt(join(root, 'data'), 'right-triangle');
  let system;
  const ask = createAsk(root, { now, askFetch: async (_, options) => {
    system = JSON.parse(options.body).messages[0].content;
    return Response.json({ choices: [{ message: { content: 'General answer' } }] });
  } });
  assert.equal((await request(ask, 'POST', '/api/ask', { question: 'What is a loop?' })).status, 200);
  assert.match(system, /full answers, solutions and code/);
  assert.doesNotMatch(system, /Problem:|hints and guiding questions only/);
});

test('Session start, finish and today routes accept query strings', async (t) => {
  const root = await fixture(t);
  const sessions = (req, res) => handleSessions(req, res, root, now);
  const started = await request(sessions, 'POST', '/api/sessions?x=1', { track: 'dsa', kind: 'full' });
  assert.equal(started.status, 201);
  const finished = await request(sessions, 'POST', `/api/sessions/${started.body.id}/finish?x=1`);
  assert.equal(finished.status, 200);
  assert.equal(finished.body.minutes, 0);
  const today = await request(sessions, 'GET', '/api/today?x=1');
  assert.equal(today.status, 200);
  assert.equal(today.body.streak, 1);
});

test('Light Session start and answer routes accept query strings', async (t) => {
  const root = await fixture(t);
  await write(root, 'content/dsa/loops/topic.json', {
    title: 'Loops', order: 1, depth: [{ id: 'why', question: 'Why loops?' }],
  });
  const light = (req, res) => handleLight(req, res, root, now);
  assert.equal((await request(light, 'POST', '/api/light?x=1')).status, 201);
  const answered = await request(light, 'POST', '/api/light/answers?x=1', {
    topicId: 'loops', questionId: 'why', answer: 'To repeat a step.',
  });
  assert.equal(answered.status, 201);
  assert.equal(answered.body.answer, 'To repeat a step.');
});

test('run route validates requests with query strings', async (t) => {
  const root = await fixture(t);
  await assert.rejects(request((req, res) => handleRun(req, res, root), 'POST', '/api/problems/right-triangle/run?x=1', {}),
    { status: 400, message: '"code" must be text' });
});

test('Sessions reject malformed JSON and non-object bodies with a 400 LearnerError', async (t) => {
  const root = await fixture(t);
  for (const body of ['{', '', 'null', '[]', '"text"']) {
    const req = Readable.from([Buffer.from(body)]);
    Object.assign(req, { method: 'POST', url: '/api/sessions' });
    await assert.rejects(handleSessions(req, { writeHead() {}, end() {} }, root, now),
      (err) => err instanceof LearnerError && err.status === 400, body);
  }
  await assert.rejects(readFile(join(root, 'data/sessions.json')), { code: 'ENOENT' });
});

test('Ask keeps its 32 KB request limit with the shared body reader', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, '.env'), 'SARVAM_API_KEY=test-key\n');
  const ask = createAsk(root, { now, askFetch: () => assert.fail('Oversized request reached provider') });
  await assert.rejects(request(ask, 'POST', '/api/ask', { question: 'Hello', padding: 'x'.repeat(32768) }),
    (err) => err instanceof LearnerError && err.status === 413);
});

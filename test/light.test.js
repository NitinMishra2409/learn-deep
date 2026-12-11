import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fakeClient, startServer } from './harness.js';

const write = async (root, path, value) => {
  await mkdir(join(root, path, '..'), { recursive: true });
  await writeFile(join(root, path), JSON.stringify(value));
};
const now = () => new Date('2026-12-07T09:00:00');

test('a Light Session starts on a clean checkout without data/', async (t) => {
  const app = await startServer({ now, setup: async (root) => {
    await rm(join(root, 'data'), { recursive: true });
    await write(root, 'content/dsa/loops/topic.json', {
      title: 'Loops', order: 1, depth: [{ id: 'why', question: 'Why loops?' }],
    });
  } });
  t.after(app.close);
  assert.equal((await app.post('/api/light')).status, 201);
});

test('a Light Session offers one old Attempt, logs light and counts immediately toward the streak', async (t) => {
  const app = await startServer({ now, clientDir: await fakeClient() });
  t.after(app.close);
  const attempt = await (await app.post('/api/problems/right-triangle/attempts')).json();
  await write(app.root, `data/attempts/right-triangle/${attempt.id}.json`, {
    ...attempt, status: 'closed', createdAt: '2026-12-01T09:00:00', tutorNote: 'Keep this',
  });
  const response = await app.post('/api/light');
  assert.equal(response.status, 201);
  const { task, session } = await response.json();
  assert.deepEqual(task, {
    kind: 'wrong-path', track: 'dsa', problemId: 'right-triangle', attemptId: attempt.id,
    href: `/problem?id=right-triangle&lightAttempt=${encodeURIComponent(attempt.id)}`,
  });
  assert.equal(session.kind, 'light');
  assert.equal(session.track, 'dsa');
  assert.equal(session.date, '2026-12-07');
  assert.equal((await app.getJson('/api/today')).streak, 1);
  const saved = await app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, {
    wrongPaths: [{ description: 'Use a fixed inner bound', whyItFails: 'Every row has the same length' }],
  });
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).tutorNote, 'Keep this');
  // The task link opens inside the SPA, query string intact.
  const link = await app.get(task.href);
  assert.equal(link.status, 200);
  assert.match(await link.text(), /spa-shell/);
  const log = JSON.parse(await readFile(join(app.root, 'data/sessions.json'), 'utf8'));
  assert.equal(log[0].id, session.id);
});

async function depthContent(app) {
  await write(app.root, 'content/dsa/loops/topic.json', {
    title: 'Loops', order: 1,
    breadth: [{ problem: 'right-triangle', shape: 'triangle' }],
    depth: [{ id: 'passed', question: 'Already passed?' }, { id: 'why', question: 'Why a nested loop?' }],
  });
  await write(app.root, 'data/progress/dsa.json', { topics: { loops: { depthPassed: ['passed'] } } });
}

test('a Light Session offers one unpassed Depth question and saves an answer for Review without passing it', async (t) => {
  const app = await startServer({ now });
  t.after(app.close);
  await depthContent(app);
  const response = await app.post('/api/light');
  assert.equal(response.status, 201);
  const { task, session } = await response.json();
  assert.deepEqual(task, {
    kind: 'depth', track: 'dsa', topicId: 'loops', questionId: 'why', question: 'Why a nested loop?',
  });
  // Only one Session may be unfinished: a second start is refused until the first is finished.
  assert.equal((await app.post('/api/light')).status, 409);
  assert.equal((await app.post(`/api/sessions/${session.id}/finish`)).status, 200);
  assert.deepEqual((await (await app.post('/api/light')).json()).task, task);
  const before = await app.getJson('/api/progress');
  const reply = await app.post('/api/light/answers', { topicId: 'loops', questionId: 'why', answer: 'Each row needs its own columns.' });
  assert.equal(reply.status, 201);
  const answer = await reply.json();
  assert.equal(answer.answer, 'Each row needs its own columns.');
  assert.equal(answer.question, 'Why a nested loop?');
  assert.equal(answer.track, 'dsa');
  assert.equal(answer.createdAt, now().toISOString());
  // The tutor's Review interface is the learner data file, not a grading API.
  assert.deepEqual(JSON.parse(await readFile(join(app.root, `data/depth-answers/${answer.id}.json`), 'utf8')), answer);
  assert.deepEqual(await app.getJson('/api/progress'), before);
  assert.equal((await app.getJson('/api/today')).streak, 1);
});

test('no Light Session is logged when only fresh Attempts or locked and passed Depth questions exist', async (t) => {
  const app = await startServer({ now });
  t.after(app.close);
  await depthContent(app);
  await write(app.root, 'data/progress/dsa.json', { topics: { loops: { depthPassed: ['passed', 'why'] } } });
  await write(app.root, 'content/dsa/arrays/topic.json', {
    title: 'Arrays', order: 2, depth: [{ id: 'locked', question: 'Why an array?' }],
  });
  const attempt = await (await app.post('/api/problems/right-triangle/attempts')).json();
  await write(app.root, `data/attempts/right-triangle/${attempt.id}.json`, { ...attempt, createdAt: now().toISOString() });
  const response = await app.post('/api/light');
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /No small task/);
  assert.equal((await app.getJson('/api/today')).streak, 0);
  await assert.rejects(readFile(join(app.root, 'data/sessions.json')), { code: 'ENOENT' });
});

test('Depth answers reject blank text, unknown or locked questions, passed questions and self-grading', async (t) => {
  const app = await startServer({ now });
  t.after(app.close);
  await depthContent(app);
  await write(app.root, 'content/dsa/arrays/topic.json', {
    title: 'Arrays', order: 2, depth: [{ id: 'locked', question: 'Why an array?' }],
  });
  const valid = { topicId: 'loops', questionId: 'why', answer: 'Each row has columns.' };
  for (const fields of [
    null, [], { ...valid, answer: '  ' }, { ...valid, answer: 42 },
    { ...valid, questionId: 'missing' }, { ...valid, questionId: 'passed' },
    { ...valid, topicId: 'arrays', questionId: 'locked' },
    { ...valid, passed: true }, { ...valid, depthPassed: ['why'] },
    { ...valid, topicId: '../../outside' },
  ]) {
    assert.equal((await app.post('/api/light/answers', fields)).status, 400);
  }
  const malformed = await fetch(app.url + '/api/light/answers', { method: 'POST', body: '{' });
  assert.equal(malformed.status, 400);
  assert.equal((await app.getJson('/api/progress')).topics.loops.depth.passed, 1);
});

test('Light Sessions skip a locked Problem with an old Attempt and offer the current Depth question', async (t) => {
  const app = await startServer({ now });
  t.after(app.close);
  await depthContent(app);
  await write(app.root, 'content/dsa/arrays/problems/array-task.json', {
    title: 'Array task', kind: 'code', statement: 'Print an array.',
  });
  await write(app.root, 'data/attempts/array-task/old.json', {
    id: 'old', createdAt: '2026-12-01T09:00:00', wrongPaths: [],
  });
  const response = await app.post('/api/light');
  assert.equal(response.status, 201);
  const { task, session } = await response.json();
  assert.equal(task.kind, 'depth');
  assert.equal(task.topicId, 'loops');
  assert.equal((await app.post(`/api/sessions/${session.id}/finish`)).status, 200);
  assert.equal((await app.getJson('/api/today')).streak, 1);
});

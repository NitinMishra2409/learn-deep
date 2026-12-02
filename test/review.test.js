import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

test('Review lists unreviewed Attempts and reflects tutor file edits without a restart', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const empty = await app.get('/api/review');
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { count: 0, attempts: [] });

  const started = await app.request('POST', '/api/problems/right-triangle/attempts');
  assert.equal(started.status, 201);
  const attempt = await started.json();
  assert.deepEqual(await app.getJson('/api/review'), {
    count: 1, attempts: [{ problemId: 'right-triangle', attemptId: attempt.id }],
  });

  const file = join(app.root, 'data/attempts/right-triangle', `${attempt.id}.json`);
  await writeFile(file, JSON.stringify({ ...attempt, reviewed: true, tutorNotes: 'Explain the bound for n=0.' }));
  assert.deepEqual(await app.getJson('/api/review'), { count: 0, attempts: [] });
});

test('only reviewed: true excludes an Attempt, across Problems and open or closed status', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const dir = join(app.root, 'data/attempts/old-problem');
  await mkdir(dir, { recursive: true });
  for (const [id, reviewed, status] of [
    ['open', false, 'open'], ['closed', 'true', 'closed'], ['reviewed', true, 'closed'],
  ]) {
    await writeFile(join(dir, `${id}.json`), JSON.stringify({ id, reviewed, status, createdAt: '2026-12-01T09:00:00Z' }));
  }
  await writeFile(join(dir, 'photo.png'), 'not JSON');
  await writeFile(join(dir, 'closed.json.pending.tmp'), 'incomplete JSON');
  await writeFile(join(app.root, 'data/attempts/.gitkeep'), '');
  const attempt = await (await app.post('/api/problems/right-triangle/attempts')).json();
  const { count, attempts } = await app.getJson('/api/review');
  assert.equal(count, 3);
  assert.deepEqual(attempts.sort((a, b) => a.attemptId.localeCompare(b.attemptId)), [
    { problemId: 'old-problem', attemptId: 'closed' },
    { problemId: 'old-problem', attemptId: 'open' },
    { problemId: 'right-triangle', attemptId: attempt.id },
  ].sort((a, b) => a.attemptId.localeCompare(b.attemptId)));
});

test('learner PATCH cannot change Review fields and keeps tutor edits during normal saves', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await (await app.post('/api/problems/right-triangle/attempts')).json();
  const url = `/api/problems/right-triangle/attempts/${attempt.id}`;
  const file = join(app.root, 'data/attempts/right-triangle', `${attempt.id}.json`);
  await writeFile(file, JSON.stringify({ ...attempt, reviewed: true, tutorNotes: 'Give a counter-example.' }));
  for (const fields of [{ reviewed: false }, { tutorNotes: 'Changed by learner' }]) {
    assert.equal((await app.request('PATCH', url, fields)).status, 400);
  }
  const response = await app.request('PATCH', url, { firstIdea: 'Grow each row by one star.' });
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.equal(saved.reviewed, true);
  assert.equal(saved.tutorNotes, 'Give a counter-example.');
  assert.equal(saved.firstIdea, 'Grow each row by one star.');
  assert.deepEqual(await app.getJson('/api/review'), { count: 0, attempts: [] });
});

test('home loads the unreviewed Attempts count', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const response = await app.get('/');
  assert.equal(response.status, 200);
  const home = await response.text();
  assert.match(home, /\/api\/review/);
  assert.match(home, /Attempts not yet reviewed/);
});

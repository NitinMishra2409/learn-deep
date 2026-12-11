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

const put = async (root, path, value) => {
  await mkdir(join(root, path, '..'), { recursive: true });
  await writeFile(join(root, path), JSON.stringify(value));
};

test('Review enriches Tutor Notes items and saved Depth Check answers without changing count/attempts', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const a = await (await app.post('/api/problems/right-triangle/attempts')).json();
  const file = `data/attempts/right-triangle/${a.id}.json`;
  await put(app.root, file, { ...a, tutorNotes: 'Why does n=0 work?' });
  await put(app.root, 'data/attempts/right-triangle/older.json', {
    ...a, id: 'older', status: 'closed', reviewed: true, tutorNotes: 'Good.', createdAt: '2026-12-01T09:00:00Z', updatedAt: '2026-12-01T09:00:00Z',
  });
  await put(app.root, 'data/attempts/right-triangle/blank.json', { ...a, id: 'blank', reviewed: true, tutorNotes: '  ', createdAt: '2026-12-02T09:00:00Z' });
  await put(app.root, 'data/depth-answers/d1.json', {
    id: 'd1', track: 'dsa', topicId: 'loops', questionId: 'why', question: 'Why?', answer: 'Because.', createdAt: '2026-12-05T09:00:00Z',
  });
  await writeFile(join(app.root, 'data/depth-answers/broken.json'), '{ not json');

  const plain = await app.getJson('/api/review');
  assert.deepEqual(plain, { count: 1, attempts: [{ problemId: 'right-triangle', attemptId: a.id }] });
  const body = await app.getJson('/api/review?detail=1');
  assert.equal(body.count, 1);
  assert.deepEqual(body.attempts, [{ problemId: 'right-triangle', attemptId: a.id }]);
  assert.deepEqual(body.tutorNotesItems.map((x) => [x.attemptId, x.reviewed]), [[a.id, false], ['older', true]]);
  assert.deepEqual(body.tutorNotesItems[0], {
    problemId: 'right-triangle', attemptId: a.id, track: 'dsa', trackTitle: 'DSA', topic: 'loops', topicTitle: 'Loop pattern printing',
    problemTitle: 'Right triangle of stars', tutorNotes: 'Why does n=0 work?', reviewed: false, status: 'open', updatedAt: a.updatedAt,
  });
  assert.deepEqual(body.depthAnswers, [{
    id: 'd1', track: 'dsa', trackTitle: 'DSA', topicId: 'loops', topicTitle: 'Loop pattern printing',
    questionId: 'why', question: 'Why?', answer: 'Because.', createdAt: '2026-12-05T09:00:00Z',
  }]);
});

test('Review hides sealed Fresh history and locked or unknown Problems from the enriched lists', async (t) => {
  const app = await startServer({ setup: async (root) => {
    await put(root, 'content/dsa/loops/problems/fresh-one.json', { title: 'Fresh one', kind: 'code', statement: 'S', fresh: true });
    await put(root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: [], depthPassed: [] } } });
  } });
  t.after(app.close);
  const notes = { tutorNotes: 'Secret old feedback', reviewed: false, wrongPaths: [], createdAt: '2026-12-01T09:00:00Z', updatedAt: '2026-12-01T09:00:00Z' };
  await put(app.root, 'data/attempts/right-triangle/old.json', { id: 'old', status: 'closed', ...notes });
  await put(app.root, 'data/attempts/ghost/g.json', { id: 'g', status: 'closed', ...notes });
  let body = await app.getJson('/api/review?detail=1');
  assert.deepEqual(body.tutorNotesItems.map((x) => x.attemptId), ['old']);
  assert.equal(body.count, 2); // existing contract still counts every unreviewed Attempt

  // Open Fresh Attempt on the same Topic seals the old Problem's history.
  await put(app.root, 'data/attempts/fresh-one/f1.json', {
    id: 'f1', problemId: 'fresh-one', status: 'open', ...notes, tutorNotes: '', createdAt: '2026-12-08T09:00:00Z',
  });
  body = await app.getJson('/api/review?detail=1');
  assert.deepEqual(body.tutorNotesItems, []);
  assert.doesNotMatch(JSON.stringify(body.tutorNotesItems), /Secret old feedback/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

test('a Problem is served with its statement but not its solution', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const res = await app.get('/api/problems/right-triangle');
  assert.equal(res.status, 200);
  const problem = await res.json();
  assert.equal(problem.title, 'Right triangle of stars');
  assert.equal(problem.kind, 'code');
  assert.match(problem.statement, /right triangle of n rows/);
  assert.equal(problem.track, 'dsa');
  assert.equal(problem.topic, 'loops');
  assert.equal(problem.solution, undefined);
});

test('the Problem page is served as HTML', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const res = await app.get('/problem?id=right-triangle');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(await res.text(), /\/api\/problems\//);
});

test('an unknown Problem is a 404', async (t) => {
  const app = await startServer();
  t.after(app.close);
  assert.equal((await app.get('/api/problems/nope')).status, 404);
});

test('Topics list their Problems and bad Problem files are reported', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const arrays = join(app.root, 'content/dsa/arrays/problems');
  const numberTheory = join(app.root, 'content/maths/number-theory/problems');
  await mkdir(arrays);
  await mkdir(numberTheory);
  await writeFile(join(arrays, 'bad-kind.json'), '{ "title": "X", "kind": "essay", "statement": "..." }');
  await writeFile(join(numberTheory, 'right-triangle.json'), '{ "title": "Dup", "kind": "math", "statement": "..." }');

  const { tracks, errors } = await app.getJson('/api/tracks');
  const loops = tracks[0].topics.find((topic) => topic.id === 'loops');
  assert.deepEqual(loops.problems, [{ id: 'right-triangle', title: 'Right triangle of stars', kind: 'code' }]);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /dsa\/arrays\/problems\/bad-kind\.json.*"kind" must be one of code, project, drill, math/);
  assert.match(errors[1], /maths\/number-theory\/problems\/right-triangle\.json.*already used/);
});

const attemptsDir = (app) => join(app.root, 'data/attempts/right-triangle');
const attemptUrl = (attempt) => `/api/problems/right-triangle/attempts/${attempt.id}`;
const startAttempt = async (app) => (await app.request('POST', '/api/problems/right-triangle/attempts')).json();

test('starting an Attempt and saving its fields writes a learner data file', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const res = await app.request('POST', '/api/problems/right-triangle/attempts');
  assert.equal(res.status, 201);
  const attempt = await res.json();
  assert.equal(attempt.problemId, 'right-triangle');
  assert.equal(attempt.status, 'open');
  assert.equal(attempt.firstIdea, '');

  const fields = {
    firstIdea: 'Print n stars on every row',
    wrongPaths: [{ description: 'Inner loop to n', whyItFails: 'n=3 prints a square, not a triangle' }],
    workingApproach: 'Inner loop to i',
    alternativeSolutions: [{ description: 'Build the row string once and grow it by one star' }],
  };
  const saved = await app.request('PATCH', attemptUrl(attempt), fields);
  assert.equal(saved.status, 200);

  const files = await readdir(attemptsDir(app));
  assert.deepEqual(files, [`${attempt.id}.json`]); // no temp files left behind
  const onDisk = JSON.parse(await readFile(join(attemptsDir(app), files[0]), 'utf8'));
  assert.deepEqual({ ...onDisk, ...fields }, onDisk);
  assert.equal(onDisk.status, 'open');
  assert.ok(onDisk.updatedAt >= onDisk.createdAt);
});

test('a Wrong Path without "why it fails" is rejected and nothing is saved', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await startAttempt(app);
  await app.request('PATCH', attemptUrl(attempt), { firstIdea: 'kept' });

  for (const wrongPath of [{ description: 'Inner loop to n' }, { description: 'Inner loop to n', whyItFails: '   ' }]) {
    const res = await app.request('PATCH', attemptUrl(attempt), { firstIdea: 'changed', wrongPaths: [wrongPath] });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /whyItFails/);
  }
  const [stored] = await app.getJson('/api/problems/right-triangle/attempts');
  assert.equal(stored.firstIdea, 'kept');
  assert.deepEqual(stored.wrongPaths, []);
});

test('fields the learner may not edit are rejected', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await startAttempt(app);
  for (const body of [{ reviewed: true }, { status: 'open' }, { firstIdea: 3 }, [1]]) {
    assert.equal((await app.request('PATCH', attemptUrl(attempt), body)).status, 400);
  }
  assert.equal((await app.request('PATCH', '/api/problems/right-triangle/attempts/nope', {})).status, 404);
  assert.equal((await app.request('POST', '/api/problems/nope/attempts')).status, 404);
});

test('reopening the Problem finds the open Attempt instead of starting another', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await startAttempt(app);
  await app.request('PATCH', attemptUrl(attempt), { firstIdea: 'half done' });

  assert.equal((await app.request('POST', '/api/problems/right-triangle/attempts')).status, 409);
  const attempts = await app.getJson('/api/problems/right-triangle/attempts');
  assert.deepEqual(attempts.map((a) => [a.id, a.status, a.firstIdea]), [[attempt.id, 'open', 'half done']]);
});

test('past Attempts on a Problem are listed newest first', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const first = await startAttempt(app);
  const closed = await (await app.request('PATCH', attemptUrl(first), { firstIdea: 'one', status: 'closed' })).json();
  assert.equal(closed.status, 'closed');
  assert.ok(closed.closedAt);

  const second = await startAttempt(app);
  assert.notEqual(second.id, first.id);
  const attempts = await app.getJson('/api/problems/right-triangle/attempts');
  assert.deepEqual(attempts.map((a) => [a.id, a.status]), [[second.id, 'open'], [first.id, 'closed']]);
});

test('quick saves to different fields never lose each other', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await startAttempt(app);
  await Promise.all([
    app.request('PATCH', attemptUrl(attempt), { firstIdea: 'idea' }),
    app.request('PATCH', attemptUrl(attempt), { workingApproach: 'approach' }),
    app.request('PATCH', attemptUrl(attempt), { alternativeSolutions: [{ description: 'alt' }] }),
  ]);
  const [stored] = await app.getJson('/api/problems/right-triangle/attempts');
  assert.equal(stored.firstIdea, 'idea');
  assert.equal(stored.workingApproach, 'approach');
  assert.deepEqual(stored.alternativeSolutions, [{ description: 'alt' }]);
});

test('fields added to the file by other features survive a save', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await startAttempt(app);
  const file = join(attemptsDir(app), `${attempt.id}.json`);
  await writeFile(file, JSON.stringify({ ...attempt, tutorNotes: 'check n=0' }));
  await app.request('PATCH', attemptUrl(attempt), { firstIdea: 'idea' });
  const onDisk = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(onDisk.tutorNotes, 'check n=0');
  assert.equal(onDisk.firstIdea, 'idea');
});

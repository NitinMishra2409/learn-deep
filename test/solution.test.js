import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

const solutionUrl = '/api/problems/right-triangle/solution';
const startAttempt = async (app) => (await app.request('POST', '/api/problems/right-triangle/attempts')).json();
const saveAttempt = (app, attempt, fields) => app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, fields);
const wrongPath = { description: 'Inner loop to n', whyItFails: 'n=3 prints a square' };

test('the reference solution is refused before the First Idea and a Wrong Path exist, saying what is missing', async (t) => {
  const app = await startServer();
  t.after(app.close);

  let res = await app.get(solutionUrl);
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /First Idea.*Wrong Path/);

  const attempt = await startAttempt(app);
  await saveAttempt(app, attempt, { firstIdea: '   ' });
  res = await app.get(solutionUrl);
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /First Idea.*Wrong Path/);

  await saveAttempt(app, attempt, { firstIdea: 'Print n stars per row' });
  res = await app.get(solutionUrl);
  assert.equal(res.status, 403);
  const { error } = await res.json();
  assert.match(error, /Wrong Path/);
  assert.doesNotMatch(error, /First Idea/);
});

test('the reference solution is served once the First Idea and one Wrong Path exist', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await startAttempt(app);
  await saveAttempt(app, attempt, { firstIdea: 'Print n stars per row', wrongPaths: [wrongPath] });

  const res = await app.get(solutionUrl);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { solution: 'Two nested loops: outer i from 1 to n, inner prints i stars.' });
});

test('a closed Attempt that passed the gate keeps the solution unlocked', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const first = await startAttempt(app);
  await saveAttempt(app, first, { firstIdea: 'idea', wrongPaths: [wrongPath], status: 'closed' });
  await startAttempt(app); // a new, empty Attempt
  assert.equal((await app.get(solutionUrl)).status, 200);
});

test('a Problem marked solved unlocks the solution without the gate', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await startAttempt(app);
  // "solved" is set by the tutor in the Attempt file; the learner cannot PATCH it.
  assert.equal((await saveAttempt(app, attempt, { solved: true })).status, 400);
  const file = join(app.root, 'data/attempts/right-triangle', `${attempt.id}.json`);
  await writeFile(file, JSON.stringify({ ...attempt, solved: true }));
  assert.equal((await app.get(solutionUrl)).status, 200);
});

test('unknown Problems and Problems without a solution are 404', async (t) => {
  const app = await startServer();
  t.after(app.close);
  assert.equal((await app.get('/api/problems/nope/solution')).status, 404);
  await writeFile(join(app.root, 'content/dsa/loops/problems/no-solution.json'),
    '{ "title": "X", "kind": "drill", "statement": "..." }');
  assert.equal((await app.get('/api/problems/no-solution/solution')).status, 404);
});

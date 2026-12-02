import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

async function write(app, file, data) {
  await mkdir(join(app.root, file, '..'), { recursive: true });
  await writeFile(join(app.root, file), JSON.stringify(data));
}

const passed = { breadthPassed: ['right-triangle'], depthPassed: ['why'] };
async function freshContent(app) {
  await write(app, 'content/dsa/loops/topic.json', {
    title: 'Loops', order: 1,
    breadth: [{ problem: 'right-triangle', shape: 'triangle' }],
    depth: [{ id: 'why', question: 'Why nested loops?' }],
  });
  for (const id of ['fresh-a', 'fresh-b']) {
    await write(app, `content/dsa/loops/problems/${id}.json`, {
      title: id, kind: 'code', statement: 'A new shape.', fresh: true, solution: 'Hidden solution',
    });
  }
}

const nextUrl = '/api/topics/loops/fresh';
const base = '/api/problems/fresh-a';

test('Fresh Problems require a Mastered Topic and never repeat an attempted Problem', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await freshContent(app);

  assert.deepEqual(await app.getJson(nextUrl), { problem: null });
  assert.equal((await app.get(base)).status, 403);
  assert.equal((await app.post(`${base}/attempts`)).status, 403);

  await write(app, 'data/progress/dsa.json', { topics: { loops: passed } });
  const { problem } = await app.getJson(nextUrl);
  assert.equal(problem.id, 'fresh-a');
  assert.equal(problem.solution, undefined);
  assert.equal((await app.post(`${base}/attempts`)).status, 201);
  assert.equal((await app.getJson(nextUrl)).problem.id, 'fresh-b');
  assert.equal((await app.post('/api/problems/fresh-b/attempts')).status, 201);
  assert.deepEqual(await app.getJson(nextUrl), { problem: null });
  assert.equal((await app.get('/api/topics/nope/fresh')).status, 404);
});

test('every Problem response hides reference solutions and all test cases', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await freshContent(app);
  await write(app, 'content/dsa/loops/problems/fresh-a.json', {
    title: 'Fresh secret', kind: 'code', statement: 'A new shape.', fresh: true,
    solution: 'SECRET SOLUTION',
    tests: [{ input: 'PUBLIC INPUT', expected: 'PUBLIC OUTPUT' },
      { input: 'SECRET INPUT', expected: 'SECRET OUTPUT', hidden: true }],
  });
  await write(app, 'data/progress/dsa.json', { topics: { loops: passed } });
  for (const url of [nextUrl, base, '/api/problems/right-triangle']) {
    const response = await app.getJson(url);
    const problem = url === nextUrl ? response.problem : response;
    assert.ok(problem.id);
    assert.equal(Object.hasOwn(problem, 'solution'), false, url);
    assert.equal(Object.hasOwn(problem, 'tests'), false, url);
    assert.doesNotMatch(JSON.stringify(response), /SECRET|PUBLIC INPUT|PUBLIC OUTPUT/);
  }
});

test('closing a failed Fresh Attempt records its outcome and marks only its Topic as a Skill Gap', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await freshContent(app);
  await write(app, 'data/progress/dsa.json', {
    tutorNotes: 'keep', topics: { loops: { ...passed, notes: 'keep too' }, arrays: { depthPassed: ['array-why'] } },
  });
  const attempt = await (await app.post(`${base}/attempts`)).json();
  const res = await app.request('PATCH', `${base}/attempts/${attempt.id}`, { status: 'closed', outcome: 'failed' });
  assert.equal(res.status, 200);
  const saved = await res.json();
  assert.equal(saved.status, 'closed');
  assert.equal(saved.outcome, 'failed');
  assert.ok(saved.closedAt);
  assert.equal((await app.getJson('/api/progress')).topics.loops.status, 'skill-gap');
  assert.deepEqual(await app.getJson(nextUrl), { problem: null });
  assert.equal((await app.get(base)).status, 200); // the closed Attempt stays readable
  assert.equal((await app.post(`${base}/attempts`)).status, 409);
  assert.equal((await app.get('/api/problems/fresh-b')).status, 403);
  assert.equal((await app.post('/api/problems/fresh-b/attempts')).status, 403);
  assert.deepEqual(JSON.parse(await readFile(join(app.root, 'data/progress/dsa.json'), 'utf8')), {
    tutorNotes: 'keep', topics: { loops: { ...passed, notes: 'keep too', skillGap: true }, arrays: { depthPassed: ['array-why'] } },
  });
});

test('old Wrong Paths are withheld by every Attempt route until the Fresh Attempt closes', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await freshContent(app);
  await write(app, 'data/progress/dsa.json', { topics: { loops: passed } });
  const oldBase = '/api/problems/right-triangle/attempts';
  const old = await (await app.post(oldBase)).json();
  const wrongPath = { description: 'OLD SECRET APPROACH', whyItFails: 'Prints a square' };
  assert.equal((await app.request('PATCH', `${oldBase}/${old.id}`, {
    status: 'closed', wrongPaths: [wrongPath],
  })).status, 200);
  await write(app, 'content/maths/number-theory/problems/prime.json', {
    title: 'Prime', kind: 'math', statement: 'Is it prime?',
  });
  const other = await (await app.post('/api/problems/prime/attempts')).json();
  await app.request('PATCH', `/api/problems/prime/attempts/${other.id}`, {
    wrongPaths: [{ description: 'OTHER TOPIC', whyItFails: 'Different Topic' }],
  });

  const fresh = await (await app.post(`${base}/attempts`)).json();
  const history = `${base}/attempts/${fresh.id}/wrong-paths`;
  for (const path of [history, oldBase]) {
    const res = await app.get(path);
    assert.equal(res.status, 403);
    assert.doesNotMatch(await res.text(), /OLD SECRET APPROACH/);
  }
  const bypass = await app.request('PATCH', `${oldBase}/${old.id}`, {});
  assert.equal(bypass.status, 403);
  assert.doesNotMatch(await bypass.text(), /OLD SECRET APPROACH/);
  assert.equal((await app.getJson(`${base}/attempts`))[0].id, fresh.id);
  assert.equal((await app.request('PATCH', `${base}/attempts/${fresh.id}`, {
    wrongPaths: [{ description: 'NEW APPROACH', whyItFails: 'Fails too' }],
  })).status, 200);
  assert.equal((await app.request('PATCH', `${base}/attempts/${fresh.id}`, {
    status: 'closed', outcome: 'passed',
  })).status, 200);

  assert.deepEqual(await app.getJson(history), {
    wrongPaths: [{ problemId: 'right-triangle', attemptId: old.id, ...wrongPath }],
  });
  assert.equal((await app.get(oldBase)).status, 200);
  assert.equal((await app.getJson('/api/progress')).topics.loops.status, 'mastered');
  assert.equal((await app.getJson(nextUrl)).problem.id, 'fresh-b');
  assert.equal((await app.get(`${base}/attempts/nope/wrong-paths`)).status, 404);
});

test('Fresh Attempts require an explicit closing outcome and keep it final', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await freshContent(app);
  await write(app, 'data/progress/dsa.json', { topics: { loops: passed } });
  const attempt = await (await app.post(`${base}/attempts`)).json();
  const url = `${base}/attempts/${attempt.id}`;
  for (const body of [null, [], { status: 'closed' }, { outcome: 'failed' },
    { status: 'closed', outcome: 'maybe' }, { status: 'closed', outcome: 'failed', wrongPaths: [{}] }]) {
    assert.equal((await app.request('PATCH', url, body)).status, 400);
  }
  assert.equal((await app.getJson(`${base}/attempts`))[0].status, 'open');
  assert.equal((await app.getJson('/api/progress')).topics.loops.status, 'mastered');
  const closes = await Promise.all(['failed', 'passed'].map((outcome) =>
    app.request('PATCH', url, { status: 'closed', outcome })));
  assert.deepEqual(closes.map((r) => r.status).sort(), [200, 409]);
  const [saved] = await app.getJson(`${base}/attempts`);
  assert.equal((await app.getJson('/api/progress')).topics.loops.status,
    saved.outcome === 'failed' ? 'skill-gap' : 'mastered');
  assert.equal((await app.request('PATCH', url, { status: 'closed', outcome: 'passed' })).status, 409);
  assert.equal((await app.post(`${base}/attempts`)).status, 409);
});

test('home and Problem pages provide Fresh Problems, Skill Gaps and closing outcomes', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const home = await (await app.get('/')).text();
  assert.match(home, /Skill Gaps/);
  assert.match(home, /Fresh Problems/);
  assert.match(home, /\/api\/topics\//);
  const page = await (await app.get('/problem?id=fresh-a')).text();
  assert.match(page, /Old Wrong Paths/);
  assert.match(page, /outcome/);
});

test('simultaneous starts cannot create multiple Attempts on a Fresh Problem', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await freshContent(app);
  await write(app, 'data/progress/dsa.json', { topics: { loops: passed } });
  const responses = await Promise.all(Array.from({ length: 4 }, () => app.post(`${base}/attempts`)));
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409, 409, 409]);
  assert.equal((await app.getJson(`${base}/attempts`)).length, 1);
});

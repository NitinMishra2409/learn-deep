import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

const base = '/api/problems/right-triangle';

test('a failing run becomes a Wrong Path with code and case, only after explaining why', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await (await app.post(`${base}/attempts`)).json();
  const code = '#include <iostream>\nint main() { std::cout << "wrong"; }';
  const res = await app.post(`${base}/run`, { code, attemptId: attempt.id });
  assert.equal(res.status, 200);
  const run = await res.json();
  assert.equal(run.verdict, 'wrong');
  const draft = { description: 'Wrong answer', code, failingCase: run.cases[0], whyItFails: '   ' };
  assert.equal((await app.request('PATCH', `${base}/attempts/${attempt.id}`, { wrongPaths: [draft] })).status, 400);
  assert.deepEqual((await app.getJson(`${base}/attempts`))[0].wrongPaths, []);

  const wrongPaths = [
    { ...draft, whyItFails: 'It prints a word instead of stars.' },
    { description: 'Hidden case', code, failingCase: run.cases[2], whyItFails: 'The same constant output cannot handle every row count.' },
  ];
  assert.deepEqual(wrongPaths[1].failingCase, { verdict: 'wrong', hidden: true });
  assert.equal((await app.request('PATCH', `${base}/attempts/${attempt.id}`, { wrongPaths })).status, 200);
  const stored = JSON.parse(await readFile(join(app.root, 'data/attempts/right-triangle', `${attempt.id}.json`), 'utf8'));
  assert.deepEqual(stored.wrongPaths, wrongPaths);
  assert.equal(stored.runs[0].code, code);
  assert.deepEqual((await app.getJson(`${base}/attempts`))[0].wrongPaths, wrongPaths);
});

test('Wrong Path attachments reject invalid types, unknown fields and hidden case details', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await (await app.post(`${base}/attempts`)).json();
  const wrongPath = { description: 'Wrong answer', whyItFails: 'Constant output' };
  for (const fields of [
    { code: 42 }, { unexpected: true }, { failingCase: null }, { failingCase: [] },
    { failingCase: { verdict: 'pass' } }, { failingCase: { verdict: 'wrong', input: 42 } },
    { failingCase: { verdict: 'wrong', unexpected: true } },
    { failingCase: { verdict: 'wrong', hidden: true, input: 'secret' } },
    { failingCase: { verdict: 'wrong', hidden: true, expected: 'secret' } },
  ]) {
    const res = await app.request('PATCH', `${base}/attempts/${attempt.id}`, { wrongPaths: [{ ...wrongPath, ...fields }] });
    assert.equal(res.status, 400, JSON.stringify(fields));
  }
});

test('a compile error can be recorded with its code and compiler output', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await (await app.post(`${base}/attempts`)).json();
  const code = 'int main() {';
  const run = await (await app.post(`${base}/run`, { code, attemptId: attempt.id })).json();
  assert.equal(run.verdict, 'compile-error');
  const wrongPath = { description: 'Compile error', code, failingCase: { verdict: run.verdict, compileOutput: run.compileOutput }, whyItFails: 'The closing brace is missing.' };
  assert.equal((await app.request('PATCH', `${base}/attempts/${attempt.id}`, { wrongPaths: [wrongPath] })).status, 200);
  assert.deepEqual((await app.getJson(`${base}/attempts`))[0].wrongPaths, [wrongPath]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './harness.js';

const triangle = (inner) => `#include <iostream>
int main() { int n; std::cin >> n;
  for (int i = 1; i <= n; i++) { for (int j = 1; j <= ${inner}; j++) std::cout << '*'; std::cout << '\\n'; } }`;

const run = (app, body) => app.request('POST', '/api/problems/right-triangle/run', body);

test('running C++ against the Problem test cases gives a verdict per case', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const res = await run(app, { code: triangle('i') });
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.equal(result.verdict, 'pass');
  assert.deepEqual(result.cases.map((c) => c.verdict), ['pass', 'pass', 'pass']);
  assert.equal(result.cases[1].input, '3\n');
  assert.equal(result.cases[1].actual, '*\n**\n***\n');
});

test('hidden test cases never reveal their input or expected output', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const result = await (await run(app, { code: triangle('n') })).json(); // prints a square
  assert.equal(result.verdict, 'wrong');
  assert.deepEqual(result.cases[1], { verdict: 'wrong', input: '3\n', expected: '*\n**\n***\n', actual: '***\n***\n***\n', error: '' });
  assert.deepEqual(result.cases[2], { verdict: 'wrong', hidden: true });

  const problem = await app.getJson('/api/problems/right-triangle');
  assert.doesNotMatch(JSON.stringify(problem), /\*\*\*\*/);
});

test('a run on custom input shows the output', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const result = await (await run(app, { code: triangle('i'), input: '2' })).json();
  assert.equal(result.verdict, 'ran');
  assert.deepEqual(result.cases, [{ verdict: 'ran', input: '2', expected: null, actual: '*\n**\n', error: '' }]);
});

test('runs are saved in the Attempt run history', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const attempt = await (await app.request('POST', '/api/problems/right-triangle/attempts')).json();
  await run(app, { code: 'int main() {', attemptId: attempt.id });
  await run(app, { code: triangle('i'), input: '1', attemptId: attempt.id });
  await app.request('PATCH', `/api/problems/right-triangle/attempts/${attempt.id}`, { firstIdea: 'nested loops' });

  const [stored] = await app.getJson('/api/problems/right-triangle/attempts');
  assert.equal(stored.firstIdea, 'nested loops');
  assert.deepEqual(stored.runs.map((r) => [r.verdict, r.input, r.code.length > 0]), [['compile-error', null, true], ['ran', '1', true]]);
  assert.match(stored.runs[0].compileOutput, /error/);
  assert.ok(stored.runs[0].at);
});

test('bad run requests are rejected', async (t) => {
  const app = await startServer();
  t.after(app.close);
  assert.equal((await run(app, {})).status, 400);
  assert.equal((await run(app, { code: 'int main(){}', input: 3 })).status, 400);
  assert.equal((await run(app, { code: 'int main(){}', attemptId: 'nope' })).status, 404);
  assert.equal((await app.request('POST', '/api/problems/nope/run', { code: '' })).status, 404);
});

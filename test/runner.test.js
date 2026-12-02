import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCpp } from '../src/runner.js';

const sum = `#include <iostream>
int main() { long a, b; std::cin >> a >> b; std::cout << a + b << "\\n"; }`;

test('a correct program passes every test case', async () => {
  const run = await runCpp(sum, [{ input: '1 2\n', expected: '3\n' }, { input: '10 5', expected: '15' }]);
  assert.equal(run.verdict, 'pass');
  assert.deepEqual(run.cases.map((c) => c.verdict), ['pass', 'pass']);
  assert.deepEqual(run.cases[0], { verdict: 'pass', input: '1 2\n', expected: '3\n', actual: '3\n', error: '' });
});

test('wrong output is reported with input, expected and actual', async () => {
  const run = await runCpp(sum, [{ input: '1 2', expected: '3' }, { input: '2 2', expected: '5' }]);
  assert.equal(run.verdict, 'wrong');
  assert.deepEqual(run.cases[1], { verdict: 'wrong', input: '2 2', expected: '5', actual: '4\n', error: '' });
});

test('a syntax error is a compile error with the compiler message', async () => {
  const run = await runCpp('int main() { return 0 }', [{ input: '', expected: '' }]);
  assert.equal(run.verdict, 'compile-error');
  assert.match(run.compileOutput, /expected ';'/);
  assert.deepEqual(run.cases, []);
});

test('a crash is a runtime error', async () => {
  const run = await runCpp('#include <cstdlib>\nint main() { std::abort(); }', [{ input: '', expected: '' }]);
  assert.equal(run.verdict, 'runtime-error');
  assert.match(run.cases[0].error, /Crashed/);
});

test('an infinite loop is stopped and reported as timeout within the limit', async () => {
  const started = Date.now();
  const run = await runCpp('int main() { volatile int x = 0; for (;;) x++; }', [{ input: '', expected: '' }], { timeLimitMs: 300 });
  assert.equal(run.verdict, 'timeout');
  assert.match(run.cases[0].error, /Too slow/);
  assert.ok(Date.now() - started < 5000);
});

test('endless output is stopped at the output cap', async () => {
  const run = await runCpp('#include <cstdio>\nint main() { for (;;) std::puts("y"); }', [{ input: '' }], { outputLimit: 1000 });
  assert.equal(run.verdict, 'runtime-error');
  assert.equal(run.cases[0].actual.length, 1000);
  assert.match(run.cases[0].error, /Too much output/);
});

test('custom input with no expected output just runs', async () => {
  const run = await runCpp(sum, [{ input: '40 2' }]);
  assert.equal(run.verdict, 'ran');
  assert.equal(run.cases[0].actual, '42\n');
  assert.equal(run.cases[0].expected, null);
});

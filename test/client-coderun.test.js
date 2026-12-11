import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capturable, diffLines, failingEvidence, summarize, verdictLabel } from '../client/src/lib/codeRun.js';

test('diffLines marks differing, missing and extra lines and ignores trailing whitespace', () => {
  assert.deepEqual(diffLines('*\n**\n***\n', '*  \n*\n***\n\n'), [
    { expected: '*', actual: '*', same: true },
    { expected: '**', actual: '*', same: false },
    { expected: '***', actual: '***', same: true },
  ]);
  assert.deepEqual(diffLines('a\nb', 'a'), [
    { expected: 'a', actual: 'a', same: true },
    { expected: 'b', actual: null, same: false },
  ]);
  assert.deepEqual(diffLines('', 'x'), [{ expected: null, actual: 'x', same: false }]);
  assert.deepEqual(diffLines('', ''), []);
});

test('summarize counts passed and hidden cases', () => {
  const cases = [{ verdict: 'pass' }, { verdict: 'wrong', hidden: true }, { verdict: 'pass' }];
  assert.equal(summarize({ verdict: 'wrong', cases }), '2 of 3 cases passed (1 hidden)');
  assert.equal(summarize({ verdict: 'pass', cases: [{ verdict: 'pass' }] }), '1 of 1 case passed');
  assert.match(summarize({ verdict: 'compile-error', cases: [] }), /did not compile/);
  assert.match(summarize({ verdict: 'ran', cases: [{ verdict: 'ran' }] }, { custom: true }), /custom input/);
  assert.match(summarize({ verdict: 'pass', cases: [] }), /no authored test cases/);
});

test('failing evidence for a hidden case carries only the verdict; visible cases are copied', () => {
  assert.deepEqual(failingEvidence({ verdict: 'wrong', hidden: true, input: 'LEAK', expected: 'LEAK' }), { verdict: 'wrong', hidden: true });
  const visible = { verdict: 'wrong', input: '3', expected: 'a', actual: 'b', error: '' };
  const copy = failingEvidence(visible);
  assert.deepEqual(copy, visible);
  assert.notEqual(copy, visible);
});

test('only wrong answers, runtime errors and timeouts are capturable cases', () => {
  assert.equal(capturable({ verdict: 'wrong' }), true);
  assert.equal(capturable({ verdict: 'timeout' }), true);
  assert.equal(capturable({ verdict: 'pass' }), false);
  assert.equal(capturable({ verdict: 'ran' }), false);
  assert.equal(verdictLabel('timeout'), 'Too slow (timeout)');
});

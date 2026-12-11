import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAttemptSaver } from '../client/src/lib/attemptSaver.js';
import { editWrongPath, expandWhy, newWrongPath, removeAt } from '../client/src/lib/attemptEdits.js';
import { askMode, solutionMissing, unlockChecklist } from '../client/src/lib/gate.js';

// A fake clock so the 500 ms debounce is deterministic.
function clock() {
  let now = 0;
  let jobs = [];
  return {
    setTimeout: (fn, ms) => { const job = { fn, at: now + ms }; jobs.push(job); return job; },
    clearTimeout: (job) => { jobs = jobs.filter((j) => j !== job); },
    tick(ms) {
      now += ms;
      const due = jobs.filter((j) => j.at <= now);
      jobs = jobs.filter((j) => j.at > now);
      due.forEach((j) => j.fn());
    },
  };
}
const settle = () => new Promise((r) => setImmediate(r));

function harness(sendImpl) {
  const log = [];
  const states = [];
  const timers = clock();
  const saver = createAttemptSaver({
    timers,
    onChange: (s) => states.push(s.status),
    send: async (id, fields) => { log.push({ id, fields }); return sendImpl ? sendImpl(id, fields, log) : { id, ...fields }; },
  });
  return { saver, log, states, timers };
}

test('typing is debounced 500 ms and only the newest text is sent', async () => {
  const { saver, log, timers, states } = harness();
  saver.touch('a', 'firstIdea', 'h');
  timers.tick(300);
  saver.touch('a', 'firstIdea', 'hello');
  timers.tick(499);
  assert.equal(log.length, 0);
  timers.tick(1);
  await settle();
  assert.deepEqual(log, [{ id: 'a', fields: { firstIdea: 'hello' } }]);
  assert.equal(saver.state.status, 'saved');
  assert.equal(states[0], 'saving');
});

test('flush sends pending text immediately and resolves true', async () => {
  const { saver, log } = harness();
  saver.touch('a', 'firstIdea', 'idea');
  saver.touch('a', 'workingApproach', 'plan');
  assert.equal(await saver.flush(), true);
  assert.deepEqual(log, [{ id: 'a', fields: { firstIdea: 'idea', workingApproach: 'plan' } }]);
});

test('requests are serialized in order, one at a time', async () => {
  let active = 0;
  let maxActive = 0;
  const { saver, log } = harness(async (id, fields) => {
    active++; maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 10));
    active--;
    return { id, ...fields };
  });
  saver.save('a', { wrongPaths: [1] });
  saver.save('a', { wrongPaths: [1, 2] });
  saver.save('a', { wrongPaths: [1, 2, 3] });
  assert.equal(await saver.flush(), true);
  assert.equal(maxActive, 1);
  assert.deepEqual(log.map((l) => l.fields.wrongPaths.length), [1, 2, 3]);
});

test('save merges pending text into the same request', async () => {
  const { saver, log } = harness();
  saver.touch('a', 'firstIdea', 'idea');
  await saver.save('a', { wrongPaths: [{ description: 'd', whyItFails: 'w' }] });
  assert.equal(log.length, 1);
  assert.deepEqual(Object.keys(log[0].fields).sort(), ['firstIdea', 'wrongPaths']);
});

test('a failed save reports the error, keeps the text, and flush retries it', async () => {
  let fail = true;
  const { saver, log } = harness(async (id, fields) => {
    if (fail) throw new Error('disk full');
    return { id, ...fields };
  });
  saver.touch('a', 'firstIdea', 'keep me');
  assert.equal(await saver.flush(), false);
  assert.equal(saver.state.status, 'error');
  assert.equal(saver.state.error, 'disk full');
  assert.deepEqual(saver.pendingFor('a'), { firstIdea: 'keep me' });
  fail = false;
  assert.equal(await saver.flush(), true);
  assert.equal(saver.state.status, 'saved');
  assert.equal(log.at(-1).fields.firstIdea, 'keep me');
});

test('editing a Wrong Path keeps its runner evidence; follow-ups change only whyItFails', () => {
  const failingCase = { verdict: 'wrong', input: '3\n', expected: '*\n', actual: '', error: '' };
  const list = [{ description: 'a', whyItFails: 'b', code: 'int main(){}', failingCase }, { description: 'c', whyItFails: 'd' }];
  const edited = editWrongPath(list, 0, { description: 'A2', whyItFails: 'B2', code: 'HACKED', failingCase: null });
  assert.deepEqual(edited[0], { description: 'A2', whyItFails: 'B2', code: 'int main(){}', failingCase });
  assert.equal(edited[1], list[1]);
  assert.deepEqual(expandWhy(list, 1, 'longer')[1], { description: 'c', whyItFails: 'longer' });
  assert.deepEqual(removeAt(list, 0), [list[1]]);
  assert.deepEqual(newWrongPath({ description: 'x', whyItFails: 'y', code: 'c' }), { description: 'x', whyItFails: 'y', code: 'c' });
});

test('gate and Ask mode mirror the server rules', () => {
  const open = { status: 'open', firstIdea: '', wrongPaths: [] };
  assert.deepEqual(solutionMissing([]), ['a First Idea', 'at least one Wrong Path']);
  assert.deepEqual(solutionMissing([open]), ['a First Idea', 'at least one Wrong Path']);
  assert.deepEqual(solutionMissing([{ ...open, firstIdea: 'x' }]), ['at least one Wrong Path']);
  assert.deepEqual(solutionMissing([{ ...open, firstIdea: 'x', wrongPaths: [{}] }]), []);
  assert.deepEqual(solutionMissing([{ ...open, solved: true }]), []);
  assert.equal(unlockChecklist([{ ...open, firstIdea: 'x' }]).items.map((i) => i.done).join(), 'true,false');
  assert.equal(askMode([open]), 'first-idea');
  assert.equal(askMode([{ ...open, firstIdea: 'x' }]), 'hint');
  assert.equal(askMode([]), 'hint');
  assert.equal(askMode([{ status: 'closed', firstIdea: 'x', wrongPaths: [{}] }]), 'full');
});

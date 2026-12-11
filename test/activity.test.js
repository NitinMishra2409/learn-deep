import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

const now = () => new Date('2026-12-07T09:00:00');
async function write(app, file, data) {
  await mkdir(join(app.root, file, '..'), { recursive: true });
  await writeFile(join(app.root, file), JSON.stringify(data));
}
const attempt = (id, extra = {}) => ({
  id, status: 'open', createdAt: `2026-12-0${id}T10:00:00.000Z`, updatedAt: `2026-12-0${id}T10:00:00.000Z`,
  firstIdea: '', wrongPaths: [], workingApproach: '', alternativeSolutions: [], ...extra,
});
const wp = { description: 'Fixed bound', whyItFails: 'Rows differ' };

test('GET /api/activity summarizes every unlocked Problem in one request and omits locked Topics', async (t) => {
  const app = await startServer({ now });
  t.after(app.close);
  assert.deepEqual(await app.getJson('/api/activity'), {
    problems: { 'right-triangle': {
      track: 'dsa', topic: 'loops', fresh: false, openAttemptId: null, attemptCount: 0, wrongPathCount: 0,
      hasTutorNotes: false, needsFollowUp: false, sealed: false,
    } },
    openAttempts: [],
    attention: { skillGaps: [], freshProblems: [], tutorNotes: [] },
  });
  // Arrays is locked: its Problems stay out of the summary.
  await write(app, 'content/dsa/arrays/problems/array-task.json', { title: 'Array', kind: 'code', statement: 'x' });
  assert.equal((await app.getJson('/api/activity')).problems['array-task'], undefined);
});

test('counts Attempts and Wrong Paths, finds the open Attempt and flags Tutor Notes needing follow-up', async (t) => {
  const app = await startServer({ now });
  t.after(app.close);
  await write(app, 'data/attempts/right-triangle/1.json', attempt('1', {
    status: 'closed', wrongPaths: [wp, wp], tutorNotes: 'Why does it fail for n=1?',
  }));
  await write(app, 'data/attempts/right-triangle/2.json', attempt('2', { wrongPaths: [wp] }));
  const summary = await app.getJson('/api/activity');
  assert.deepEqual(summary.problems['right-triangle'], {
    track: 'dsa', topic: 'loops', fresh: false, openAttemptId: '2', attemptCount: 2, wrongPathCount: 3,
    hasTutorNotes: true, needsFollowUp: true, sealed: false,
  });
  assert.deepEqual(summary.openAttempts, [{
    problemId: 'right-triangle', attemptId: '2', track: 'dsa', topic: 'loops', updatedAt: '2026-12-02T10:00:00.000Z',
  }]);
  assert.deepEqual(summary.attention.tutorNotes, [{ track: 'dsa', topic: 'loops', problemId: 'right-triangle', attemptId: '1' }]);

  // Once the tutor marks the Attempt reviewed the notes remain, but need no follow-up.
  await write(app, 'data/attempts/right-triangle/1.json', attempt('1', {
    status: 'closed', wrongPaths: [wp, wp], tutorNotes: 'Why does it fail for n=1?', reviewed: true,
  }));
  const after = await app.getJson('/api/activity');
  assert.equal(after.problems['right-triangle'].hasTutorNotes, true);
  assert.equal(after.problems['right-triangle'].needsFollowUp, false);
  assert.deepEqual(after.attention.tutorNotes, []);
});

async function freshContent(app) {
  await write(app, 'content/dsa/loops/topic.json', {
    title: 'Loops', order: 1,
    breadth: [{ problem: 'right-triangle', shape: 'triangle' }],
    depth: [{ id: 'why', question: 'Why nested loops?' }],
  });
  await write(app, 'content/dsa/loops/problems/fresh-a.json', {
    title: 'Fresh A', kind: 'code', statement: 'New.', fresh: true, solution: 'Hidden',
  });
  await write(app, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['right-triangle'], depthPassed: ['why'] } } });
}

test('lists Skill Gaps and available Fresh Problems on Mastered Topics', async (t) => {
  const app = await startServer({ now });
  t.after(app.close);
  await freshContent(app);
  assert.deepEqual((await app.getJson('/api/activity')).attention, {
    skillGaps: [], freshProblems: [{ track: 'dsa', topic: 'loops', problemId: 'fresh-a' }], tutorNotes: [],
  });
  await write(app, 'data/progress/dsa.json', { topics: { loops: {
    breadthPassed: ['right-triangle'], depthPassed: ['why'], skillGap: true,
  } } });
  const gap = (await app.getJson('/api/activity')).attention;
  assert.deepEqual(gap.skillGaps, [{ track: 'dsa', topic: 'loops' }]);
  assert.deepEqual(gap.freshProblems, []);
});

test('an open Fresh Attempt seals the rest of its Topic: no counts, notes or open Attempts leak', async (t) => {
  const app = await startServer({ now });
  t.after(app.close);
  await freshContent(app);
  await write(app, 'data/attempts/right-triangle/1.json', attempt('1', {
    status: 'closed', wrongPaths: [wp], tutorNotes: 'Secret old feedback',
  }));
  await write(app, 'data/attempts/fresh-a/3.json', attempt('3'));
  const summary = await app.getJson('/api/activity');
  assert.deepEqual(summary.problems['right-triangle'], {
    track: 'dsa', topic: 'loops', fresh: false, openAttemptId: null, attemptCount: 0, wrongPathCount: 0,
    hasTutorNotes: false, needsFollowUp: false, sealed: true,
  });
  assert.equal(summary.problems['fresh-a'].openAttemptId, '3');
  assert.equal(summary.problems['fresh-a'].sealed, false);
  assert.deepEqual(summary.attention.tutorNotes, []);
  assert.deepEqual(summary.openAttempts.map((a) => a.problemId), ['fresh-a']);
  assert.equal(JSON.stringify(summary).includes('Secret'), false);
});

test("/api/today carries the weekly rhythm for the Today launchpad", async (t) => {
  const app = await startServer({ now });
  t.after(app.close);
  const today = await app.getJson('/api/today');
  assert.equal(today.weekday, 0); // Monday
  assert.equal(today.week.length, 7);
  assert.deepEqual(today.week[0], today.suggested);
  assert.deepEqual(today.week[6], ['dsa', 'maths']); // a single weighted Track repeats daily
});

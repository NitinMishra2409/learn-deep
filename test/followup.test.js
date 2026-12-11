import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

const evidence = { code: 'int main(){}', failingCase: { verdict: 'wrong', input: '3\n', expected: '*\n', actual: '', error: '' } };
const first = { description: 'Fixed bound', whyItFails: 'Rows differ' };
const second = { description: 'Print a square', whyItFails: 'Rows must grow', ...evidence };

async function seed(app, extra = {}) {
  const dir = join(app.root, 'data/attempts/right-triangle');
  await mkdir(dir, { recursive: true });
  const attempt = {
    id: 'a1', problemId: 'right-triangle', status: 'closed', createdAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:00:00.000Z',
    closedAt: '2026-12-06T10:30:00.000Z', firstIdea: 'Loops', wrongPaths: [first, second], workingApproach: 'Nested', alternativeSolutions: [{ description: 'Recursion' }],
    tutorNotes: 'Why does it fail for n=1?', ...extra,
  };
  await writeFile(join(dir, 'a1.json'), JSON.stringify(attempt));
  return attempt;
}
const patch = (app, fields) => app.request('PATCH', '/api/problems/right-triangle/attempts/a1', fields);
const stored = async (app) => JSON.parse(await readFile(join(app.root, 'data/attempts/right-triangle/a1.json'), 'utf8'));

test('a closed Attempt accepts a fuller whyItFails and appended Wrong Paths, keeping evidence', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await seed(app);
  const wrongPaths = [{ ...first, whyItFails: 'Rows differ: n=1 prints 3 stars' }, second, { description: 'Follow-up', whyItFails: 'Answers the tutor' }];
  const res = await patch(app, { wrongPaths });
  assert.equal(res.status, 200);
  const file = await stored(app);
  assert.deepEqual(file.wrongPaths, wrongPaths);
  assert.deepEqual(file.wrongPaths[1].failingCase, evidence.failingCase);
  assert.equal(file.tutorNotes, 'Why does it fail for n=1?');
  assert.equal(file.status, 'closed');
});

test('a closed Attempt refuses deletes, description or evidence changes and other fields', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const before = await seed(app);
  const bad = [
    { wrongPaths: [first] },
    { wrongPaths: [{ ...first, description: 'Renamed' }, second] },
    { wrongPaths: [first, { ...second, code: 'changed' }] },
    { wrongPaths: [first, { description: second.description, whyItFails: second.whyItFails }] },
    { workingApproach: 'Edited' },
    { alternativeSolutions: [] },
    { firstIdea: 'Edited' },
    { status: 'closed' },
  ];
  for (const fields of bad) assert.equal((await patch(app, fields)).status, 409, JSON.stringify(fields));
  assert.deepEqual(await stored(app), before);
});

test('an open Attempt still allows editing and deleting Wrong Paths and Alternative Solutions', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await seed(app, { status: 'open', closedAt: null });
  assert.equal((await patch(app, { wrongPaths: [{ ...second, description: 'Edited' }], alternativeSolutions: [] })).status, 200);
  const file = await stored(app);
  assert.equal(file.wrongPaths.length, 1);
  assert.equal(file.wrongPaths[0].code, evidence.code);
  assert.deepEqual(file.alternativeSolutions, []);
});

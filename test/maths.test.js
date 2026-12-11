import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

// A maths Problem, added per test so the shared fixture stays unchanged.
async function startWithMathsProblem() {
  const app = await startServer();
  const dir = join(app.root, 'content/maths/number-theory/problems');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'expand-square.json'), JSON.stringify({
    title: 'Expand a square', kind: 'math', statement: 'Expand (x + 1)^2.', solution: 'x^2 + 2x + 1',
  }));
  const attempt = await (await app.request('POST', '/api/problems/expand-square/attempts')).json();
  return { app, attempt, photos: `/api/problems/expand-square/attempts/${attempt.id}/photos` };
}

const upload = (app, path, type, bytes) => fetch(app.url + path, { method: 'POST', headers: { 'Content-Type': type }, body: bytes });
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

test('a maths Attempt records plain-text steps and a wrong step as a Wrong Path', async (t) => {
  const { app, attempt } = await startWithMathsProblem();
  t.after(app.close);
  const fields = {
    firstIdea: '(x + 1)^2 = x^2 + 1',
    wrongPaths: [{ description: '(x + 1)^2 = x^2 + 1', whyItFails: 'x = 1 gives 4 on the left, 2 on the right' }],
    workingApproach: '(x + 1)(x + 1) = x^2 + x + x + 1 = x^2 + 2x + 1',
  };
  assert.equal((await app.request('PATCH', `/api/problems/expand-square/attempts/${attempt.id}`, fields)).status, 200);
  const [stored] = await app.getJson('/api/problems/expand-square/attempts');
  assert.deepEqual({ ...stored, ...fields }, stored);
});

test('a photo of paper work is saved next to the Attempt and served back', async (t) => {
  const { app, attempt, photos } = await startWithMathsProblem();
  t.after(app.close);
  const res = await upload(app, photos, 'image/png', png);
  assert.equal(res.status, 201);
  const saved = await res.json();
  assert.equal(saved.photos.length, 1);
  const [name] = saved.photos;
  assert.match(name, /\.png$/);

  const dir = join(app.root, 'data/attempts/expand-square');
  assert.deepEqual((await readFile(join(dir, name))), png);
  assert.equal((await readdir(dir)).filter((f) => f.endsWith('.tmp')).length, 0);

  // Later saves of the Attempt keep the photo.
  await app.request('PATCH', `/api/problems/expand-square/attempts/${attempt.id}`, { firstIdea: 'idea' });
  const [stored] = await app.getJson('/api/problems/expand-square/attempts');
  assert.deepEqual(stored.photos, [name]);

  const view = await app.get(`${photos}/${name}`);
  assert.equal(view.status, 200);
  assert.equal(view.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await view.arrayBuffer()), png);
});

test('photos of the wrong type, too large, or for a missing Attempt are refused', async (t) => {
  const { app, photos } = await startWithMathsProblem();
  t.after(app.close);
  assert.equal((await upload(app, photos, 'image/svg+xml', '<svg/>')).status, 415);
  assert.equal((await upload(app, photos, 'image/jpeg', Buffer.alloc(10 * 1024 * 1024 + 1))).status, 413);
  assert.equal((await upload(app, photos, 'image/jpeg', Buffer.alloc(0))).status, 400);
  assert.equal((await upload(app, '/api/problems/expand-square/attempts/nope/photos', 'image/png', png)).status, 404);
  const [stored] = await app.getJson('/api/problems/expand-square/attempts');
  assert.equal(stored.photos, undefined);
});

test('only recorded photo files can be fetched', async (t) => {
  const { app, photos } = await startWithMathsProblem();
  t.after(app.close);
  await writeFile(join(app.root, 'data/secret.png'), 'secret');
  for (const name of ['..%2F..%2Fsecret.png', '..%2F..%2F..%2Fdata%2Fsecret.png', 'other.png']) {
    assert.equal((await app.get(`${photos}/${name}`)).status, 404, name);
  }
});

test('JPEG, WebP and HEIC photos are accepted and served with their own content type; exactly 10 MB is allowed', async (t) => {
  const { app, photos } = await startWithMathsProblem();
  t.after(app.close);
  for (const [type, ext] of [['image/jpeg', 'jpg'], ['image/webp', 'webp'], ['image/heic', 'heic']]) {
    const res = await upload(app, photos, type, png);
    assert.equal(res.status, 201, type);
    const saved = await res.json();
    const name = saved.photos.at(-1);
    assert.match(name, new RegExp(`\\.${ext}$`));
    const view = await app.get(`${photos}/${name}`);
    assert.equal(view.headers.get('content-type'), type);
  }
  assert.equal((await upload(app, photos, 'image/png', Buffer.alloc(10 * 1024 * 1024))).status, 201);
});

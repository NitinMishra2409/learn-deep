import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

test('lists every Track with its Topics in order', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const { tracks, errors } = await app.getJson('/api/tracks');
  assert.deepEqual(errors, []);
  assert.deepEqual(
    tracks.map((track) => [track.id, track.title, track.topics.map((topic) => topic.id)]),
    [
      ['dsa', 'DSA', ['loops', 'arrays']],
      ['maths', 'Maths', ['number-theory']],
    ],
  );
});

test('a new Track folder appears without a restart', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await app.getJson('/api/tracks');
  await mkdir(join(app.root, 'content/web-dev/html-basics'), { recursive: true });
  await writeFile(join(app.root, 'content/web-dev/track.json'), '{ "title": "Web Dev", "weight": 2 }');
  await writeFile(join(app.root, 'content/web-dev/html-basics/topic.json'), '{ "title": "HTML basics", "order": 1 }');
  const { tracks } = await app.getJson('/api/tracks');
  const webDev = tracks.find((track) => track.id === 'web-dev');
  assert.equal(webDev.title, 'Web Dev');
  assert.deepEqual(webDev.topics.map((topic) => topic.title), ['HTML basics']);
});

test('bad content files are reported and the rest still loads', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const content = join(app.root, 'content');
  await writeFile(join(content, 'dsa/loops/topic.json'), '{ "order": 1 }');
  await writeFile(join(content, 'dsa/arrays/topic.json'), '{ "title": "Arrays", "order": 2, "requires": ["number-theory", "nope"] }');
  await mkdir(join(content, 'broken'));
  await writeFile(join(content, 'broken/track.json'), '{ not json');
  await mkdir(join(content, 'no-file'));

  const res = await app.get('/api/tracks');
  assert.equal(res.status, 200);
  const { tracks, errors } = await res.json();
  assert.deepEqual(tracks.map((track) => track.id), ['dsa', 'maths']);
  assert.deepEqual(tracks[0].topics.map((topic) => topic.id), ['arrays']);
  assert.equal(errors.length, 4);
  assert.match(errors.find((e) => e.includes('loops')), /dsa\/loops\/topic\.json.*"title"/);
  assert.match(errors.find((e) => e.includes('nope')), /dsa\/arrays\/topic\.json.*unknown Topic "nope"/);
  assert.match(errors.find((e) => e.includes('broken')), /broken\/track\.json.*JSON/);
  assert.match(errors.find((e) => e.includes('no-file')), /no-file\/track\.json.*missing/);

  // Server is still up after reporting.
  assert.equal((await app.get('/')).status, 200);
});

test('the home page is served as HTML', async (t) => {
  const app = await startServer();
  t.after(app.close);
  const res = await app.get('/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(await res.text(), /\/api\/tracks/);
});

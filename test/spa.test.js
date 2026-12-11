import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './harness.js';

// A tiny stand-in for the Vite build, so these tests never need `npm run build`.
async function fakeClient() {
  const dir = await mkdtemp(join(tmpdir(), 'learn-deep-client-'));
  await mkdir(join(dir, 'assets'));
  await writeFile(join(dir, 'index.html'),
    '<!doctype html><meta name="learn-deep-base" content=""><div id="root">spa-shell</div><script src="/assets/app.js"></script>');
  await writeFile(join(dir, 'assets/app.js'), 'console.log("app")');
  await writeFile(join(dir, 'secret.txt'), 'outside assets');
  return dir;
}

test('client routes under /app get the SPA shell with the base, query strings included', async (t) => {
  const app = await startServer({ clientDir: await fakeClient() });
  t.after(app.close);
  for (const path of ['/app', '/app/', '/app/tracks/dsa', '/app/problem?id=right-triangle&lightAttempt=a1', '/app/review', '/app/anything/else']) {
    const res = await app.get(path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type'), /text\/html/);
    const html = await res.text();
    assert.match(html, /spa-shell/);
    assert.match(html, /name="learn-deep-base" content="\/app"/);
  }
});

test('the legacy pages, /api and /gitea keep working next to the SPA', async (t) => {
  const app = await startServer({ clientDir: await fakeClient() });
  t.after(app.close);
  assert.match(await (await app.get('/')).text(), /Start 25-minute Session/);
  assert.match(await (await app.get('/problem?id=right-triangle')).text(), /<script/);
  assert.equal((await app.get('/gitea/README.md')).status, 200);
  assert.equal((await app.getJson('/api/today')).activeSession, null);
  assert.equal((await app.get('/api/nope')).status, 404);
  assert.equal((await app.get('/app/api/tracks')).status, 200); // a client route, not the API: API stays at /api
  assert.match(await (await app.get('/app/api/tracks')).text(), /spa-shell/);
});

test('built assets are served with the right type and cannot escape the build folder', async (t) => {
  const app = await startServer({ clientDir: await fakeClient() });
  t.after(app.close);
  const js = await app.get('/assets/app.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.equal((await app.get('/assets/missing.js')).status, 404);
  assert.equal((await app.get('/assets/%2e%2e/secret.txt')).status, 404);
  assert.equal((await app.get('/assets/%zz')).status, 404);
});

test('with spaBase "" the SPA takes over the root routes but /api and /gitea still win', async (t) => {
  const app = await startServer({ clientDir: await fakeClient(), spaBase: '' });
  t.after(app.close);
  for (const path of ['/', '/tracks/dsa', '/problem?id=x', '/review']) {
    const html = await (await app.get(path)).text();
    assert.match(html, /spa-shell/, path);
    assert.match(html, /name="learn-deep-base" content=""/);
  }
  assert.equal((await app.get('/gitea/README.md')).status, 200);
  assert.ok((await app.getJson('/api/tracks')).tracks.length);
  assert.equal((await app.get('/favicon.ico')).status, 404);
});

test('a missing build says how to build instead of crashing', async (t) => {
  const app = await startServer({ clientDir: join(tmpdir(), 'learn-deep-no-such-build') });
  t.after(app.close);
  const res = await app.get('/app');
  assert.equal(res.status, 503);
  assert.match(await res.text(), /npm run build/);
  assert.equal((await app.get('/')).status, 200); // legacy home unaffected
});

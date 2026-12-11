import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeClient, startServer } from './harness.js';

// Raw request that does not follow redirects.
const raw = (app, path, method = 'GET') => fetch(app.url + path, { method, redirect: 'manual' });

test('every client route gets the SPA shell at the root, query strings included', async (t) => {
  const app = await startServer({ clientDir: await fakeClient() });
  t.after(app.close);
  for (const path of [
    '/', '/tracks/dsa', '/tracks/maths', '/problem?id=right-triangle',
    '/problem?id=right-triangle&lightAttempt=a1', '/review', '/anything/else',
  ]) {
    const res = await app.get(path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    const html = await res.text();
    assert.match(html, /spa-shell/, path);
    assert.match(html, /name="learn-deep-base" content=""/, path);
  }
  // HEAD works too (link checkers, reload).
  const head = await raw(app, '/review', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});

test('/api and /gitea win over the SPA, and an unknown API path stays a 404', async (t) => {
  const app = await startServer({ clientDir: await fakeClient() });
  t.after(app.close);
  assert.equal((await app.get('/gitea/README.md')).status, 200);
  assert.equal((await app.getJson('/api/today')).activeSession, null);
  assert.ok((await app.getJson('/api/tracks')).tracks.length);
  const missing = await app.get('/api/nope');
  assert.equal(missing.status, 404);
  assert.doesNotMatch(await missing.text(), /spa-shell/);
  assert.equal((await app.get('/favicon.ico')).status, 404);
  assert.equal((await app.get('/.env')).status, 404); // a dotfile is never a client route
  assert.equal((await app.get('/.git/config')).status, 404);
  // The retired static pages are really gone: no file is served under their names.
  assert.equal((await app.get('/index.html')).status, 404);
  assert.equal((await app.get('/problem.html')).status, 404);
});

test('the retired /app rollout mount redirects to the same path at the root, query kept', async (t) => {
  const app = await startServer({ clientDir: await fakeClient() });
  t.after(app.close);
  const cases = {
    '/app': '/',
    '/app/': '/',
    '/app/tracks/dsa': '/tracks/dsa',
    '/app/review': '/review',
    '/app/problem?id=right-triangle': '/problem?id=right-triangle',
    '/app/problem?id=right-triangle&lightAttempt=a1': '/problem?id=right-triangle&lightAttempt=a1',
  };
  for (const [from, to] of Object.entries(cases)) {
    const res = await raw(app, from);
    assert.equal(res.status, 308, from);
    assert.equal(res.headers.get('location'), to, from);
  }
  // Following the redirect lands in the SPA.
  const followed = await app.get('/app/problem?id=right-triangle&lightAttempt=a1');
  assert.equal(followed.status, 200);
  assert.equal(new URL(followed.url).pathname + new URL(followed.url).search, '/problem?id=right-triangle&lightAttempt=a1');
  assert.match(await followed.text(), /spa-shell/);
  // /apple and /application are not the retired mount; they are ordinary client routes.
  assert.equal((await raw(app, '/apple')).status, 200);
  // POST is never redirected, and a double slash cannot turn into an off-site redirect.
  assert.notEqual((await raw(app, '/app/review', 'POST')).status, 308);
  const sneaky = await raw(app, '/app//evil.example/x');
  assert.equal(sneaky.headers.get('location'), '/evil.example/x');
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

test('an SPA mounted under another prefix still works and does not redirect', async (t) => {
  const app = await startServer({ clientDir: await fakeClient(), spaBase: '/app' });
  t.after(app.close);
  for (const path of ['/app', '/app/tracks/dsa', '/app/problem?id=right-triangle']) {
    const res = await raw(app, path);
    assert.equal(res.status, 200, path);
    const html = await res.text();
    assert.match(html, /spa-shell/);
    assert.match(html, /name="learn-deep-base" content="\/app"/);
  }
  assert.equal((await app.get('/')).status, 404); // outside the base
  assert.equal((await app.get('/gitea/README.md')).status, 200);
});

test('a missing build says how to build instead of crashing, and the API keeps working', async (t) => {
  const app = await startServer({ clientDir: join(tmpdir(), 'learn-deep-no-such-build') });
  t.after(app.close);
  for (const path of ['/', '/problem?id=right-triangle']) {
    const res = await app.get(path);
    assert.equal(res.status, 503, path);
    assert.match(await res.text(), /npm run build/);
  }
  assert.equal((await app.get('/api/tracks')).status, 200);
});

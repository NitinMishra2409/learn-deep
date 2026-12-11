import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../src/server.js';

// Starts the server on a fresh temp copy of test/fixture (content/ + data/).
// Tests may add or break files under `root`; no other test sees it.
// `options` go to createServer, e.g. { now } to fix the clock.
export async function startServer({ setup, ...options } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'learn-deep-'));
  await cp(new URL('./fixture', import.meta.url), root, { recursive: true });
  await setup?.(root);
  const server = createServer(root, options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    root,
    url,
    get: (path) => fetch(url + path),
    getJson: async (path) => (await fetch(url + path)).json(),
    // Sends `body` as JSON; resolves to the raw Response.
    request: (method, path, body) => fetch(url + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    post: (path, body) => fetch(url + path, { method: 'POST', body: JSON.stringify(body ?? {}) }),
    // Also drops keep-alive connections (browsers keep them open), so close never hangs.
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}

// A tiny stand-in for the Vite build (index.html shell + one asset), so server tests never need
// `npm run build`. Pass the folder as `clientDir` to startServer.
export async function fakeClient() {
  const dir = await mkdtemp(join(tmpdir(), 'learn-deep-client-'));
  await mkdir(join(dir, 'assets'));
  await writeFile(join(dir, 'index.html'),
    '<!doctype html><meta name="learn-deep-base" content=""><div id="root">spa-shell</div><script src="/assets/app.js"></script>');
  await writeFile(join(dir, 'assets/app.js'), 'console.log("app")');
  await writeFile(join(dir, 'secret.txt'), 'outside assets');
  return dir;
}

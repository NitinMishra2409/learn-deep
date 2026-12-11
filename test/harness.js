import { cp, mkdtemp } from 'node:fs/promises';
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

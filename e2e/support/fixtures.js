import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test as base, expect } from '@playwright/test';
import { startServer } from '../../test/harness.js';

// The SPA owns the root routes (/, /problem, /review, ...). Specs still build URLs with this base.
export const SPA_BASE = '';

const MINUTE = 60_000;

// A server clock that starts at a fixed local Monday 09:00 and moves with real time, plus
// a manual `shift` so a test can jump the server forward (e.g. "20 minutes into a Session").
function makeClock(start = '2026-12-07T09:00:00') {
  const t0 = Date.now();
  const origin = new Date(start).getTime();
  const clock = {
    shiftMs: 0,
    now: () => new Date(origin + (Date.now() - t0) + clock.shiftMs),
    advance(ms) { clock.shiftMs += ms; },
  };
  return clock;
}

// Fixtures every E2E spec can use (later tickets extend this file, not replace it):
//   app        live server over a fresh temp copy of test/fixture. { url, root, clock, get, getJson, post, request }
//              `root` is the data/content folder, so a test can seed files (data/sessions.json, attempts...)
//   appOptions per-describe overrides for createServer/startServer, via test.use({ appOptions: { setup } })
//              Ask setup counts as skipped unless `askSetup: true`, so the dialog stays out of other specs.
//   goto(path) opens an SPA route, e.g. goto('/problem?id=right-triangle'); the base is added for you
export const test = base.extend({
  appOptions: [{}, { option: true }],

  app: async ({ appOptions }, use) => {
    const { start, askSetup, setup, ...serverOptions } = appOptions; // `start`: initial server date, e.g. '2026-12-07T09:00:00'
    const clock = makeClock(start);
    const app = await startServer({
      spaBase: SPA_BASE, ...serverOptions, now: clock.now,
      setup: async (root) => {
        if (!askSetup) {
          await mkdir(join(root, 'data'), { recursive: true });
          await writeFile(join(root, 'data/ask-setup.json'), '{ "skipped": true }\n');
        }
        await setup?.(root);
      },
    });
    await use({ ...app, clock });
    await app.close();
  },

  goto: async ({ page, app }, use) => {
    await use((path = '/') => page.goto(app.url + SPA_BASE + (path === '/' ? '' : path)));
  },
});

export { expect, MINUTE };

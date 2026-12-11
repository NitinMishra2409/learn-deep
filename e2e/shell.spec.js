import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect, SPA_BASE, MINUTE } from './support/fixtures.js';

const topBar = (page) => page.getByRole('banner');
const timer = (page) => page.getByRole('timer', { name: 'Session timer' });

async function startFromTopBar(page, track) {
  await topBar(page).getByRole('button', { name: 'Start Session' }).click();
  if (track) await page.getByLabel('Track').selectOption({ label: track });
  await page.getByRole('button', { name: 'Start 25-minute Session' }).click();
}

test.describe('theme', () => {
  test('opens in Warm Obsidian dark and a 1-click toggle to Warm Paper persists across reloads', async ({ page, goto }) => {
    await goto('/');
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(await theme()).toBe('dark');
    const dark = await background();

    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    expect(await theme()).toBe('light');
    expect(await background()).not.toBe(dark);

    await page.reload();
    expect(await theme()).toBe('light');
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await page.reload();
    expect(await theme()).toBe('dark');
    expect(await background()).toBe(dark);
  });
});

test.describe('top bar', () => {
  test('stays mounted across routes and shows breadcrumbs, streak and the unreviewed Attempts badge', async ({ page, app, goto }) => {
    await writeFile(join(app.root, 'data/sessions.json'), JSON.stringify([
      { id: 'a', date: '2026-12-06', track: 'dsa', kind: 'full', minutes: 25 },
      { id: 'b', date: '2026-12-05', track: 'dsa', kind: 'full', minutes: 25 },
    ]));
    await mkdir(join(app.root, 'data/attempts/right-triangle'), { recursive: true });
    await writeFile(join(app.root, 'data/attempts/right-triangle/one.json'),
      JSON.stringify({ id: 'one', createdAt: '2026-12-06T10:00:00.000Z', status: 'open', wrongPaths: [] }));

    await goto('/');
    await expect(topBar(page).getByText('2-day streak')).toBeVisible();
    await expect(topBar(page).getByRole('link', { name: 'Review: 1 unreviewed Attempts' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Today');

    // Client-side navigation: the page is never reloaded, and the Top Bar keeps its state.
    await page.evaluate(() => { window.__sameDocument = true; });
    await topBar(page).getByRole('link', { name: /Review: 1 unreviewed/ }).click();
    await expect(page).toHaveURL(app.url + SPA_BASE + '/review');
    await expect(page.getByRole('heading', { name: 'Review Hub' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Review');
    await expect(topBar(page).getByText('2-day streak')).toBeVisible();

    await page.getByRole('link', { name: 'Learn Deep, go to Today' }).click();
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
  });

  test('Track routes show the Track title in the breadcrumb, unknown Tracks and routes say so', async ({ page, goto }) => {
    await goto('/tracks/maths');
    await expect(page.getByRole('heading', { name: 'Maths', level: 1 })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Maths');

    await goto('/tracks/nope');
    await expect(page.getByRole('heading', { name: 'Track not found' })).toBeVisible();

    await goto('/no/such/screen');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(topBar(page).getByRole('button', { name: 'Switch to light theme' })).toBeVisible();
  });

  test('query strings survive a direct load of a client route', async ({ page, app, goto }) => {
    await goto('/problem?id=right-triangle&lightAttempt=a1');
    await expect(page.getByRole('heading', { name: 'right-triangle' })).toBeVisible();
    await expect(page).toHaveURL(`${app.url}${SPA_BASE}/problem?id=right-triangle&lightAttempt=a1`);
    // While the classic page exists, the placeholder hands the same query to it.
    await expect(page.getByRole('link', { name: /classic page/ })).toHaveAttribute('href', '/problem?id=right-triangle&lightAttempt=a1');
  });

  test('does not overflow horizontally when tiled half-screen with a running Session', async ({ page, goto }) => {
    await page.setViewportSize({ width: 640, height: 800 });
    await goto('/');
    await startFromTopBar(page);
    await expect(timer(page)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('persistent Session timer', () => {
  test('starts on the suggested Track, is logged on the server and survives reloads and navigation', async ({ page, app, goto }) => {
    await goto('/');
    await topBar(page).getByRole('button', { name: 'Start Session' }).click();
    // Monday: the weekly rhythm suggests DSA, and it is pre-selected.
    await expect(page.getByLabel('Track')).toHaveValue('dsa');
    await page.getByRole('button', { name: 'Start 25-minute Session' }).click();

    await expect(timer(page)).toHaveText(/^2[45]:\d\d$/);
    await expect(topBar(page).getByRole('button', { name: 'Start Session' })).toHaveCount(0);
    const { activeSession } = await app.getJson('/api/today');
    expect(activeSession).toMatchObject({ track: 'dsa', kind: 'full' });

    // Jump the server 10 minutes ahead and reload: remaining time is recovered from the server.
    app.clock.advance(10 * MINUTE);
    await page.reload();
    await expect(timer(page)).toHaveText(/^1[45]:\d\d$/);
    const remaining = async () => {
      const [m, s] = (await timer(page).innerText()).split(':').map(Number);
      return m * 60 + s;
    };
    expect(await remaining()).toBeLessThanOrEqual(15 * 60);
    expect(await remaining()).toBeGreaterThan(14 * 60 + 50);

    // Route changes keep it too.
    await topBar(page).getByRole('link', { name: /^Review:/ }).click();
    await expect(page.getByRole('heading', { name: 'Review Hub' })).toBeVisible();
    await expect(timer(page)).toBeVisible();
    await expect(topBar(page).getByText('DSA', { exact: true })).toBeVisible();
  });

  test('a second overlapping Session is prevented, in the UI and on the server', async ({ browser, page, app, goto }) => {
    // A second tab that loaded before any Session existed.
    const stale = await (await browser.newContext()).newPage();
    await stale.goto(app.url + SPA_BASE);
    await stale.getByRole('button', { name: 'Start Session' }).click();

    await goto('/');
    await startFromTopBar(page, 'Maths');
    await expect(timer(page)).toBeVisible();

    // The stale tab tries to start another one: refused cleanly, and it adopts the running Session.
    await stale.getByRole('button', { name: 'Start 25-minute Session' }).click();
    await expect(stale.getByRole('status').filter({ hasText: 'already running' })).toBeVisible();
    await expect(stale.getByRole('timer', { name: 'Session timer' })).toBeVisible();
    await expect(stale.getByRole('banner').getByText('Maths', { exact: true })).toBeVisible();

    const second = await page.request.post(app.url + '/api/sessions', { data: { track: 'dsa', kind: 'full' } });
    expect(second.status()).toBe(409);
    expect((await second.json()).activeSession.track).toBe('maths');
    const light = await page.request.post(app.url + '/api/light');
    expect(light.status()).toBe(409);
    const unfinished = (await app.getJson('/api/today')).activeSession;
    expect(unfinished.track).toBe('maths');
    await stale.context().close();
  });

  test('reaching 0:00 turns into calm overtime without stealing focus; Finish Session records minutes and the streak', async ({ page, app, goto }) => {
    await goto('/');
    await startFromTopBar(page);
    await expect(timer(page)).toBeVisible();
    await expect(topBar(page).getByText('0-day streak')).toBeVisible();

    // 3 seconds left on the server clock, then the page recovers that remaining time.
    app.clock.advance(25 * MINUTE - 3000);
    await page.reload();
    await expect(timer(page)).toHaveText(/^00:0[1-3]$/);

    const toggle = page.getByRole('button', { name: 'Switch to light theme' });
    await toggle.focus();
    await expect(timer(page)).toHaveText('25:00 ✓ · +0m', { timeout: 10_000 });
    await expect(toggle).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'Finish Session' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Session saved · 25 min' })).toBeVisible();
    await expect(timer(page)).toHaveCount(0);
    await expect(topBar(page).getByText('1-day streak')).toBeVisible();
    await expect(topBar(page).getByRole('button', { name: 'Start Session' })).toBeVisible();

    const today = await app.getJson('/api/today');
    expect(today.activeSession).toBeNull();
    expect(today.streak).toBe(1);
  });

  test('overtime counts whole minutes past 25:00 and the finished Session records the elapsed minutes', async ({ page, app, goto }) => {
    await goto('/');
    await startFromTopBar(page);
    await expect(timer(page)).toBeVisible();
    app.clock.advance(28 * MINUTE);
    await page.reload();
    await expect(timer(page)).toHaveText('25:00 ✓ · +3m');
    await page.getByRole('button', { name: 'Finish Session' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Session saved · 28 min' })).toBeVisible();
  });
});

test.describe('legacy pages and server routes during rollout', () => {
  test('the classic home and Problem pages and the Gitea guide still work', async ({ page, app }) => {
    await page.goto(app.url + '/');
    await expect(page.getByRole('heading', { name: 'learn-deep' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start 25-minute Session' })).toBeVisible();
    const guide = await page.request.get(app.url + '/gitea/README.md');
    expect(guide.status()).toBe(200);
    expect(await guide.text()).toContain('Local fake GitHub (Gitea)');
    expect((await page.request.get(app.url + '/api/tracks')).status()).toBe(200);
    expect((await page.request.get(app.url + '/problem?id=right-triangle')).status()).toBe(200);
  });
});

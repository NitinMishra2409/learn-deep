import { test, expect, SPA_BASE } from './support/fixtures.js';

const topBar = (page) => page.getByRole('banner');

// Every screen is served by the SPA at its real URL: direct loads and reloads keep the
// Persistent Top Bar and the full query string.
const ROUTES = [
  { path: '/', heading: { name: 'Today', level: 1 } },
  { path: '/tracks/dsa', heading: { name: 'DSA', level: 1 } },
  { path: '/problem?id=right-triangle', heading: { name: 'Right triangle of stars', level: 1 } },
  { path: '/review', heading: { name: 'Review Hub', level: 1 } },
];

test.describe('SPA cutover', () => {
  for (const { path, heading } of ROUTES) {
    test(`direct load and reload of ${path} render in the SPA with the Top Bar`, async ({ page, app, goto }) => {
      await goto(path);
      await expect(page.getByRole('heading', heading)).toBeVisible();
      await expect(topBar(page).getByRole('link', { name: 'Learn Deep, go to Today' })).toBeVisible();
      await expect(topBar(page).getByRole('button', { name: 'Command Palette' })).toBeVisible();
      await page.reload();
      await expect(page).toHaveURL(app.url + SPA_BASE + path);
      await expect(page.getByRole('heading', heading)).toBeVisible();
      await expect(topBar(page).getByRole('link', { name: /^Review:/ })).toBeVisible();
    });
  }

  test('a Light Session link keeps both query parameters through load and reload', async ({ page, app, goto }) => {
    await goto('/problem?id=right-triangle&lightAttempt=a1');
    await expect(page.getByRole('heading', { name: 'Light Session: one Wrong Path' })).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(`${app.url}/problem?id=right-triangle&lightAttempt=a1`);
    await expect(page.getByRole('heading', { name: 'Light Session: one Wrong Path' })).toBeVisible();
    await expect(topBar(page).getByRole('button', { name: 'Command Palette' })).toBeVisible();
  });

  test('the retired /app mount redirects to the same screen at the root', async ({ page, app }) => {
    await page.goto(`${app.url}/app/problem?id=right-triangle&lightAttempt=a1`);
    await expect(page).toHaveURL(`${app.url}/problem?id=right-triangle&lightAttempt=a1`);
    await expect(page.getByRole('heading', { name: 'Light Session: one Wrong Path' })).toBeVisible();
    await page.goto(`${app.url}/app`);
    await expect(page).toHaveURL(`${app.url}/`);
    await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
    await page.goto(`${app.url}/app/review`);
    await expect(page).toHaveURL(`${app.url}/review`);
  });

  test('the legacy static pages are gone but /api and /gitea keep working', async ({ app }) => {
    expect((await app.get('/index.html')).status).toBe(404);
    expect((await app.get('/problem.html')).status).toBe(404);
    expect((await app.get('/api/tracks')).status).toBe(200);
    const guide = await app.get('/gitea/README.md');
    expect(guide.status).toBe(200);
    expect(await guide.text()).toContain('Local fake GitHub (Gitea)');
    expect((await app.get('/api/nope')).status).toBe(404);
  });
});

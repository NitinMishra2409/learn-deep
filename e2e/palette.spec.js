import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect, SPA_BASE } from './support/fixtures.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), JSON.stringify(data));
};
const topBar = (page) => page.getByRole('banner');
const palette = (page) => page.getByRole('dialog', { name: 'Command Palette' });
const field = (page) => palette(page).getByRole('combobox');
const option = (page, name) => palette(page).getByRole('option', { name });
const open = async (page) => {
  await expect(topBar(page).getByRole('button', { name: 'Command Palette' })).toBeVisible(); // the app has mounted
  await page.keyboard.press('ControlOrMeta+k');
  await expect(palette(page)).toBeVisible();
  await expect(field(page)).toBeFocused();
};
const run = async (page, query, name) => {
  await open(page);
  await field(page).fill(query);
  await expect(option(page, name)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(palette(page)).toBeHidden();
};

// loops: Current, with a locked Arrays Topic that holds a Problem the learner must never be offered.
const base = async (root) => {
  await put(root, 'content/dsa/arrays/problems/locked-sum.json', { title: 'Locked sum of arrays', kind: 'code', statement: 'Sum it.' });
  await put(root, 'content/dsa/loops/problems/second.json', { title: 'Second pattern', kind: 'code', statement: 'More.' });
  await put(root, 'content/maths/number-theory/problems/gcd.json', { title: 'Greatest common divisor', kind: 'math', statement: 'Find gcd(12, 18).' });
  await put(root, 'content/dsa/loops/topic.json', { title: 'Loop pattern printing', order: 1, requires: [], depth: [{ id: 'why', question: 'Why does the bound change?' }] });
};

test.describe('Command Palette', () => {
  test.use({ appOptions: { setup: base } });

  test('opens with Ctrl/Cmd+K on every route, closes with Escape or the same shortcut, and returns focus', async ({ page, goto }) => {
    for (const path of ['/', '/tracks/dsa', '/problem?id=right-triangle', '/review', '/no/such/screen']) {
      await goto(path);
      await expect(topBar(page)).toBeVisible();
      const askButton = page.getByRole('button', { name: 'Ask', exact: true });
      await askButton.focus();
      await open(page);
      await page.keyboard.press('Escape');
      await expect(palette(page)).toBeHidden();
      await expect(askButton).toBeFocused();
      await open(page);
      await page.keyboard.press('ControlOrMeta+k');
      await expect(palette(page)).toBeHidden();
      await expect(askButton).toBeFocused();
    }
    // The Top Bar button opens it too, and a fresh open starts with an empty search.
    await goto('/');
    await topBar(page).getByRole('button', { name: 'Command Palette' }).click();
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue('');
  });

  test('is an accessible combobox over a listbox: arrows move the active option, Enter runs it', async ({ page, app, goto }) => {
    await goto('/review');
    await open(page);
    await expect(field(page)).toHaveAttribute('aria-expanded', 'true');
    const list = palette(page).getByRole('listbox', { name: 'Results' });
    await expect(list).toBeVisible();
    await expect(field(page)).toHaveAttribute('aria-controls', (await list.getAttribute('id')));

    const activeName = async () => {
      const id = await field(page).getAttribute('aria-activedescendant');
      return page.locator(`[id="${id}"]`).innerText();
    };
    await field(page).fill('go to');
    await expect(option(page, /Go to Today/)).toHaveAttribute('aria-selected', 'true');
    await expect(activeName()).resolves.toContain('Go to Today');
    await page.keyboard.press('ArrowDown');
    await expect(option(page, /Go to Review/)).toHaveAttribute('aria-selected', 'true');
    await expect(option(page, /Go to Today/)).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('ArrowDown'); // wraps
    await expect(option(page, /Go to Today/)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowUp'); // wraps back
    await expect(option(page, /Go to Review/)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await expect(palette(page)).toBeHidden();
    await expect(page).toHaveURL(app.url + SPA_BASE + '/');
    await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  });

  test('fuzzy-matches unlocked Problems, Topics and Tracks and navigates to them', async ({ page, app, goto }) => {
    await goto('/');
    await run(page, 'rtstars', /Right triangle of stars/);
    await expect(page).toHaveURL(app.url + SPA_BASE + '/problem?id=right-triangle');
    await expect(page.getByRole('heading', { name: 'Right triangle of stars', level: 1 })).toBeVisible();

    await run(page, 'lpp', /^Loop pattern printing/);
    await expect(page).toHaveURL(app.url + SPA_BASE + '/tracks/dsa#topic-loops');
    await expect(page.getByRole('region', { name: /Loop pattern printing/ })).toBeVisible();

    await run(page, 'maths', /^Maths Track roadmap/);
    await expect(page).toHaveURL(app.url + SPA_BASE + '/tracks/maths');

    await run(page, 'greatest div', /Greatest common divisor/);
    await expect(page).toHaveURL(app.url + SPA_BASE + '/problem?id=gcd');
    // Browser Back still works after palette navigation.
    await page.goBack();
    await expect(page).toHaveURL(app.url + SPA_BASE + '/tracks/maths');
  });

  test('Locked Problems never appear as launchable targets, though their Topic stays reachable', async ({ page, goto }) => {
    await goto('/');
    await open(page);
    await field(page).fill('Locked sum of arrays');
    await expect(palette(page).getByText(/No matches/)).toBeVisible();
    await expect(palette(page).getByRole('option')).toHaveCount(0);
    await field(page).fill('locked-sum');
    await expect(palette(page).getByRole('option')).toHaveCount(0);
    // The Locked Topic is findable (to read why it is locked) and says so.
    await field(page).fill('arrays');
    await expect(option(page, /Arrays/)).toContainText('Locked');
    await expect(palette(page).getByRole('group', { name: 'Problems' })).toHaveCount(0);
  });

  test('shows a short grouped list when empty and announces the result count', async ({ page, goto }) => {
    await goto('/');
    await open(page);
    for (const name of ['Actions', 'Problems', 'Topics', 'Tracks']) {
      await expect(palette(page).getByRole('group', { name })).toBeVisible();
    }
    await field(page).fill('zzzzzz');
    await expect(palette(page).getByRole('status').filter({ hasText: 'No results' })).toHaveCount(1);
  });

  test('typing into the Problem notebook is untouched by opening and closing the palette', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto('/problem?id=right-triangle');
    await page.getByRole('button', { name: 'Start Attempt' }).click();
    const idea = page.getByLabel('First Idea');
    await idea.fill('Nested loops with a growing bound');
    await open(page);
    await page.keyboard.press('Escape');
    await expect(idea).toBeFocused();
    await expect(idea).toHaveValue('Nested loops with a growing bound');
  });

  test('actions: start and finish a Session, toggle Ask, switch theme, go to Review and Today', async ({ page, app, goto }) => {
    await goto('/tracks/maths');
    const timer = page.getByRole('timer', { name: 'Session timer' });

    await run(page, 'start maths', /Start Maths Session/);
    await expect(timer).toBeVisible();
    expect((await app.getJson('/api/today')).activeSession.track).toBe('maths');
    // Once a Session is running the start commands go away and Finish appears.
    await open(page);
    await field(page).fill('start');
    await expect(palette(page).getByRole('option', { name: /^Start .*Session/ })).toHaveCount(0);
    await field(page).fill('finish');
    await expect(option(page, /Finish Session/)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(timer).toHaveCount(0);
    expect((await app.getJson('/api/today')).activeSession).toBeNull();

    await run(page, 'ask', /Toggle Ask drawer/);
    await expect(page.getByRole('dialog', { name: 'Ask' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Ask' })).toBeHidden();

    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    expect(await theme()).toBe('dark');
    await run(page, 'theme', /Switch to Warm Paper/);
    await expect.poll(theme).toBe('light');
    await run(page, 'theme', /Switch to Warm Obsidian/);
    await expect.poll(theme).toBe('dark');

    await run(page, 'review', /Go to Review/);
    await expect(page).toHaveURL(app.url + SPA_BASE + '/review');
    await run(page, 'today', /Go to Today/);
    await expect(page).toHaveURL(app.url + SPA_BASE + '/');
  });

  test('Start Light Session opens the Depth Check drawer on Today, logs a light Session and refuses a second Session', async ({ page, app, goto }) => {
    await goto('/review');
    await run(page, 'light', /Start Light Session/);
    await expect(page).toHaveURL(app.url + SPA_BASE + '/');
    await expect(page.getByRole('dialog', { name: 'Light Session focus' })).toContainText('Why does the bound change?');
    expect((await app.getJson('/api/today')).activeSession.kind).toBe('light');
    await page.keyboard.press('Escape');
    await open(page);
    await field(page).fill('light');
    await expect(palette(page).getByRole('option', { name: /Start Light Session/ })).toHaveCount(0);
  });

  test('is usable at a 640px half-screen: no overflow with the Top Bar and a running Session', async ({ page, goto }) => {
    await page.setViewportSize({ width: 640, height: 800 });
    await goto('/');
    await run(page, 'start dsa', /Start DSA Session/);
    await expect(page.getByRole('timer', { name: 'Session timer' })).toBeVisible();
    await open(page);
    await field(page).fill('o');
    const box = await palette(page).boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(640);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
});

test.describe('Command Palette with a sealed Fresh Attempt', () => {
  test.use({ appOptions: { setup: async (root) => {
    await put(root, 'content/dsa/loops/topic.json', {
      title: 'Loop pattern printing', order: 1, requires: [],
      breadth: [{ problem: 'right-triangle', shape: 'triangle' }], depth: [{ id: 'q1', question: 'Why?' }],
    });
    await put(root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['right-triangle'], depthPassed: ['q1'] } } });
    await put(root, 'content/dsa/loops/problems/fresh-one.json', { title: 'Fresh stars', kind: 'code', statement: 'Fresh.', fresh: true });
  } } });

  test('other Problems of the Topic are not offered while the Fresh Attempt is open, and return once it closes', async ({ page, app, goto }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto('/problem?id=fresh-one');

    await open(page);
    await field(page).fill('right triangle');
    await expect(option(page, /Right triangle of stars/)).toBeVisible(); // not sealed yet
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Start Attempt' }).click();
    await expect(page.getByText('Fresh Problem · Topic History Sealed')).toBeVisible();
    await open(page);
    await field(page).fill('right triangle');
    await expect(palette(page).getByText(/No matches/)).toBeVisible();
    await field(page).fill('fresh stars');
    await expect(option(page, /Fresh stars/)).toBeVisible();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Passed', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Close as Passed' }).click();
    await expect(page.getByRole('region', { name: 'Fresh Problem outcome' })).toBeVisible();
    await open(page);
    await field(page).fill('right triangle');
    await expect(option(page, /Right triangle of stars/)).toBeVisible();
  });
});

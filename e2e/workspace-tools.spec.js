import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, expect } from './support/fixtures.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), JSON.stringify(data));
};
const content = async (root) => {
  await put(root, 'content/dsa/loops/problems/project-one.json', { title: 'Profile page', kind: 'project', statement: 'Build a page.' });
  await put(root, 'content/dsa/loops/problems/drill-one.json', { title: 'Stage a file', kind: 'drill', statement: 'Stage one file.', setup: { files: { 'a.txt': 'x', 'src/b.txt': 'y' }, gitInit: true } });
  await put(root, 'content/dsa/loops/problems/math-one.json', { title: 'Divisibility', kind: 'math', statement: 'Does 6 divide 84?' });
};
const attemptsOf = async (root, problem) => {
  const dir = join(root, 'data/attempts', problem);
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(join(dir, f), 'utf8'))));
};

// 1x1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const img = (name, mimeType = 'image/png') => ({ name, mimeType, buffer: PNG });

test.describe('project Problems', () => {
  test.use({ appOptions: { setup: content } });

  test('validates, saves and links a public GitHub repo, and shows it on the past Attempt', async ({ page, app, goto }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto('/problem?id=project-one');
    await page.getByRole('button', { name: 'Start Attempt' }).click();
    await expect(page.getByLabel('What I assumed')).toBeVisible();
    await expect(page.getByLabel('Why it broke (required)')).toBeVisible();

    const field = page.getByLabel('Public GitHub repo');
    await field.fill('https://gitlab.com/x/y');
    await page.getByRole('button', { name: 'Save repo link' }).click();
    await expect(page.getByText('Use the form https://github.com/<owner>/<repo>').first()).toBeVisible();
    expect((await attemptsOf(app.root, 'project-one'))[0].repoUrl).toBeUndefined();

    await field.fill('  https://github.com/octocat/hello-world  ');
    await page.getByRole('button', { name: 'Save repo link' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Repo link saved' })).toBeVisible();
    const link = page.getByRole('link', { name: /github\.com\/octocat\/hello-world/ });
    await expect(link).toHaveAttribute('href', 'https://github.com/octocat/hello-world');
    await expect.poll(async () => (await attemptsOf(app.root, 'project-one'))[0].repoUrl).toBe('https://github.com/octocat/hello-world');

    // Finish the Attempt; the repo link is listed under Past Attempts.
    await page.getByRole('button', { name: /Finish Attempt/ }).click();
    await page.reload();
    const past = page.locator('details').filter({ hasText: 'github.com/octocat/hello-world' });
    await past.first().locator('summary').click();
    await expect(past.first().getByRole('link', { name: /github\.com\/octocat\/hello-world/ })).toBeVisible();
  });
});

test.describe('drill Problems', () => {
  let practiceRoot;
  test.beforeAll(async () => { practiceRoot = await mkdtemp(join(tmpdir(), 'learn-deep-e2e-practice-')); });
  test.afterAll(async () => { await rm(practiceRoot, { recursive: true, force: true }); });
  test.use({ appOptions: { setup: content, get practiceRoot() { return practiceRoot; } } });

  test('creates a disposable practice folder with a copyable cd command, seeded files and the Gitea guide link', async ({ page, context, goto }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto('/problem?id=drill-one');
    await page.getByRole('button', { name: 'Start Attempt' }).click();
    await expect(page.getByLabel('Command I ran')).toBeVisible();
    await expect(page.getByLabel('Why it was wrong (required)')).toBeVisible();

    const guide = page.getByRole('link', { name: 'gitea/README.md' });
    await expect(guide).toHaveAttribute('href', '/gitea/README.md');

    await page.getByRole('button', { name: 'Create fresh practice folder' }).click();
    const folder = page.getByRole('group', { name: 'Practice folder' });
    await expect(folder).toBeVisible();
    await expect(folder.getByText(/git init has been run/)).toBeVisible();
    await expect(folder.getByRole('list', { name: 'Seeded files' }).getByRole('listitem')).toHaveText(['a.txt', 'src/b.txt']);

    const cd = (await folder.getByTestId('cd-command').textContent()).trim();
    expect(cd).toMatch(/^cd "/);
    const path = cd.slice(4, -1);
    expect(dirname(path)).toBe(practiceRoot);
    expect((await stat(join(path, '.git'))).isDirectory()).toBe(true);
    expect(await readFile(join(path, 'src/b.txt'), 'utf8')).toBe('y');

    await folder.getByRole('button', { name: 'Copy cd command' }).click();
    await expect(folder.getByText('Copied')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(cd);

    // Each click creates a brand-new folder.
    await page.getByRole('button', { name: 'Create another fresh practice folder' }).click();
    await expect.poll(async () => (await readdir(practiceRoot)).length).toBe(2);
  });
});

test.describe('math Problems', () => {
  test.use({ appOptions: { setup: content } });

  const dropFiles = (page, selector, names) => page.evaluate(async ({ selector, names, b64 }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    for (const n of names) dt.items.add(new File([bytes], n, { type: 'image/png' }));
    const el = document.querySelector(selector);
    el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, { selector, names, b64: PNG.toString('base64') });

  test('uploads by picker, drag-and-drop and paste without losing typing, then inspects in a zoomable lightbox', async ({ page, app, goto }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto('/problem?id=math-one');
    await page.getByRole('button', { name: 'Start Attempt' }).click();
    await expect(page.getByLabel('The wrong step')).toBeVisible();

    // Unsaved typing in First Idea survives every upload route.
    const idea = page.getByRole('textbox', { name: 'First Idea', exact: true });
    await idea.fill('84 = 6 * 14 so 6 divides it');

    // File picker: JPEG, WebP, HEIC and PNG.
    await page.getByLabel('Photos of paper work').setInputFiles([
      img('a.jpg', 'image/jpeg'), img('b.webp', 'image/webp'), img('c.heic', 'image/heic'),
    ]);
    const gallery = page.getByRole('list', { name: 'Uploaded paper work photos' });
    await expect(gallery.getByRole('listitem')).toHaveCount(3);
    await expect(idea).toHaveValue('84 = 6 * 14 so 6 divides it');

    // Drag and drop.
    await idea.pressSequentially(' (dropped)');
    await dropFiles(page, '[aria-label="Paper work photo drop zone"]', ['d.png']);
    await expect(gallery.getByRole('listitem')).toHaveCount(4);

    // Clipboard paste while the notebook field is focused.
    await idea.pressSequentially(' (pasted)');
    await page.evaluate((b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, PNG.toString('base64'));
    await expect(gallery.getByRole('listitem')).toHaveCount(5);
    await expect(idea).toHaveValue('84 = 6 * 14 so 6 divides it (dropped) (pasted)');

    // Rejected: wrong type.
    await page.getByLabel('Photos of paper work').setInputFiles({ name: 'x.gif', mimeType: 'image/gif', buffer: PNG });
    await expect(page.getByRole('status').filter({ hasText: 'not a JPEG, PNG, WebP or HEIC image' })).toBeVisible();
    await expect(gallery.getByRole('listitem')).toHaveCount(5);

    // Disk state: 5 photos on the Attempt and the typing saved too.
    await expect.poll(async () => {
      const [a] = await attemptsOf(app.root, 'math-one');
      return [a.photos.length, a.firstIdea];
    }).toEqual([5, '84 = 6 * 14 so 6 divides it (dropped) (pasted)']);

    // Lightbox: open, zoom, move, close with Escape, focus returns.
    const thumb = gallery.getByRole('button', { name: 'Open photo 4 of 5' });
    await thumb.click();
    const box = page.getByRole('dialog', { name: 'Paper work photo 4 of 5' });
    await expect(box).toBeVisible();
    await expect(box.getByRole('img', { name: 'Paper work photo 4' })).toBeVisible();
    await expect(box.getByRole('status', { name: 'Zoom level' })).toHaveText('100%');
    await box.getByRole('button', { name: 'Zoom in' }).click();
    await expect(box.getByRole('status', { name: 'Zoom level' })).toHaveText('150%');
    await page.keyboard.press('+');
    await expect(box.getByRole('status', { name: 'Zoom level' })).toHaveText('200%');
    await box.getByRole('button', { name: 'Reset zoom' }).click();
    await expect(box.getByRole('status', { name: 'Zoom level' })).toHaveText('100%');
    await box.getByRole('button', { name: 'Next photo' }).click();
    await expect(page.getByRole('dialog', { name: 'Paper work photo 5 of 5' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(thumb).toBeFocused();

    // Finish the Attempt: thumbnails appear under Past Attempts and still open the lightbox.
    await page.getByRole('button', { name: /Finish Attempt/ }).click();
    await page.reload();
    const past = page.locator('details');
    await past.first().locator('summary').click();
    const pastThumbs = past.first().getByRole('list', { name: 'Paper work photos in this Attempt' }).getByRole('button');
    await expect(pastThumbs).toHaveCount(5);
    await pastThumbs.first().click();
    await expect(page.getByRole('dialog', { name: 'Paper work photo 1 of 5' })).toBeVisible();
    await page.getByRole('button', { name: 'Close photo' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

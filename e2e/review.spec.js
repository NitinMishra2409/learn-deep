import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect, SPA_BASE } from './support/fixtures.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), JSON.stringify(data));
};
const attempt = (id, problemId, extra = {}) => ({
  id, problemId, status: 'closed', createdAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:00:00.000Z',
  firstIdea: 'idea', wrongPaths: [], workingApproach: '', alternativeSolutions: [], ...extra,
});
const topBar = (page) => page.getByRole('banner');

test.describe('Review Hub', () => {
  test.use({ appOptions: { setup: async (root) => {
    await put(root, 'content/dsa/loops/problems/second.json', { title: 'Second problem', kind: 'code', statement: 'Do it.' });
    await put(root, 'data/attempts/right-triangle/pend.json', attempt('pend', 'right-triangle', { tutorNotes: 'Why does n=0 print nothing?' }));
    await put(root, 'data/attempts/right-triangle/done.json', attempt('done', 'right-triangle', {
      reviewed: true, tutorNotes: 'Well explained.', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    }));
    await put(root, 'data/attempts/second/plain.json', attempt('plain', 'second'));
    await put(root, 'data/depth-answers/d1.json', {
      id: 'd1', track: 'dsa', topicId: 'loops', questionId: 'why', question: 'Why does the bound change?', answer: 'Rows grow by one.', createdAt: '2026-12-05T09:00:00.000Z',
    });
  } } });

  test('badge shows the count and a follow-up indicator, and the hub splits Tutor Notes', async ({ page, app, goto }) => {
    await goto('/');
    const badge = topBar(page).getByRole('link', { name: /^Review:/ });
    await expect(badge).toHaveAccessibleName('Review: 2 unreviewed Attempts, 1 Tutor Notes follow-up pending');
    await expect(topBar(page).getByTestId('follow-up-dot')).toBeVisible();
    await badge.click();
    await expect(page).toHaveURL(app.url + SPA_BASE + '/review');

    const pending = page.getByRole('list', { name: 'Follow-up Pending' });
    await expect(pending.getByRole('article')).toHaveCount(1);
    await expect(pending).toContainText('Why does n=0 print nothing?');
    await expect(pending).toContainText('DSA · Loop pattern printing');
    const reviewed = page.getByRole('list', { name: 'Reviewed Feedback' });
    await expect(reviewed).toContainText('Well explained.');
    await expect(reviewed).not.toContainText('Why does n=0');

    const queue = page.getByRole('region', { name: 'Unreviewed Attempts' });
    await expect(queue).toContainText('Second problem');
    await expect(queue).toContainText('Right triangle of stars');
    const depth = page.getByRole('region', { name: 'Depth Check answers' });
    await expect(depth).toContainText('Why does the bound change?');
    await expect(depth).toContainText('Rows grow by one.');
  });

  test('one click jumps to the Problem and shows the Tutor Notes', async ({ page, app, goto }) => {
    await goto('/review');
    await page.getByRole('list', { name: 'Follow-up Pending' }).getByRole('link', { name: 'Open Attempt: Right triangle of stars' }).click();
    await expect(page).toHaveURL(app.url + SPA_BASE + '/problem?id=right-triangle');
    await expect(page.getByRole('note', { name: 'Tutor Notes' }).first()).toBeVisible();
  });

  test('Copy Review Prompt copies the tutor handoff with confirmation', async ({ page, context, goto }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await goto('/review');
    await page.getByRole('button', { name: 'Copy Review Prompt' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Review prompt copied' })).toBeVisible();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain('docs/tutor-guide.md');
    expect(text).toContain('Review');
  });

  test('narrow Top Bar does not overflow with the follow-up indicator', async ({ page, goto }) => {
    await page.setViewportSize({ width: 640, height: 800 });
    await goto('/');
    await expect(topBar(page).getByTestId('follow-up-dot')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test('empty Review Hub shows calm empty states', async ({ page, goto }) => {
  await goto('/review');
  await expect(page.getByText('No follow-ups waiting')).toBeVisible();
  await expect(page.getByText('Nothing is waiting for Review.')).toBeVisible();
  await expect(page.getByText('No reviewed feedback yet.')).toBeVisible();
});

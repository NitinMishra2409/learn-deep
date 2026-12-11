import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect } from './support/fixtures.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), data);
};
const drawer = (page) => page.getByRole('dialog', { name: 'Ask' });
const askButton = (page) => page.getByRole('button', { name: 'Ask', exact: true });

test.describe('Saved Animations', () => {
  const script = (title) => ({
    title,
    block: 'array',
    steps: [
      { array: [1, 3, 5, 7, 9], pointers: { lo: 0, hi: 4, mid: 2 }, highlight: [2], caption: '5 is less than 7, so search right.' },
      { array: [1, 3, 5, 7, 9], pointers: { lo: 3, hi: 4, mid: 3 }, highlight: [3], caption: 'Found 7 at index 3.' },
    ],
  });
  const titles = ['Binary search, take 1', 'Binary search, take 2'];
  const calls = [];
  const askFetch = async () => {
    calls.push(1);
    const content = JSON.stringify(script(titles[Math.min(calls.length - 1, 1)]));
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
  };
  test.use({ appOptions: { setup: (root) => put(root, '.env', 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-key\n'), askFetch } });

  test('replays the saved Animation and the regenerate button replaces it', async ({ page, app, goto }) => {
    await goto('/');
    await askButton(page).click();
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).click();
    const ask = async () => {
      await drawer(page).getByRole('textbox', { name: 'What to animate' }).fill('animate binary search');
      await drawer(page).getByRole('button', { name: 'Animate', exact: true }).last().click();
    };
    await ask();
    await expect(drawer(page).getByRole('region', { name: 'Animation: Binary search, take 1' })).toBeVisible();
    await ask();
    await expect(drawer(page).getByRole('region', { name: 'Animation: Binary search, take 1' })).toBeVisible();
    expect(calls).toHaveLength(1);

    await drawer(page).getByRole('button', { name: 'Regenerate' }).click();
    await expect(drawer(page).getByRole('region', { name: 'Animation: Binary search, take 2' })).toBeVisible();
    expect(calls).toHaveLength(2);
    const saved = JSON.parse(await readFile(join(app.root, 'data', 'animations', 'binary-search.json'), 'utf8'));
    expect(saved.title).toBe('Binary search, take 2');
  });
});

test.describe('Refused Animations', () => {
  const askFetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"title": "x", "block": "video", "steps": []}' } }] }), { status: 200 });
  test.use({ appOptions: { setup: (root) => put(root, '.env', 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-key\n'), askFetch } });

  test('a refusal names what can be animated and says it was logged', async ({ page, goto }) => {
    await goto('/');
    await askButton(page).click();
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).click();
    await drawer(page).getByRole('textbox', { name: 'What to animate' }).fill('animate a sunset');
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).last().click();
    await expect(drawer(page)).toContainText("Can't animate this yet.");
    await expect(drawer(page)).toContainText('call stacks');
    await expect(drawer(page)).toContainText('logged');
    await expect(drawer(page)).not.toContainText('works on an array');
  });
});

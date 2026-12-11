import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect } from './support/fixtures.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), typeof data === 'string' ? data : JSON.stringify(data));
};
const drawer = (page) => page.getByRole('dialog', { name: 'Ask' });

test.describe('Animation mode: stack and scope boxes', () => {
  const lanes = (stack) => [{ name: 'Call stack', kind: 'stack', items: stack }];
  const script = {
    title: 'A closure keeps its scope alive',
    block: 'stack',
    steps: [
      {
        lanes: lanes(['global', 'make']),
        boxes: { global: { label: 'Global', vars: {} }, make: { label: 'makeCounter()', vars: { count: 0 }, parent: 'global' } },
        highlight: ['make'],
        caption: 'makeCounter runs and creates count.',
      },
      {
        lanes: lanes(['global']),
        boxes: { global: { label: 'Global', vars: { counter: 'fn' } }, make: { label: 'makeCounter()', vars: { count: 0 }, parent: 'global' } },
        highlight: ['make'],
        caption: 'makeCounter returns, but its scope lives on.',
      },
    ],
  };
  const askFetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(script) } }] }), { status: 200 });
  test.use({ appOptions: { setup: (root) => put(root, '.env', 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-key\n'), askFetch } });

  test('draws the call stack and the scope a closure keeps alive, step by step', async ({ page, goto }) => {
    await goto('/');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).click();
    await drawer(page).getByRole('textbox', { name: 'What to animate' }).fill('animate closures');
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).last().click();

    const player = drawer(page).getByRole('region', { name: 'Animation: A closure keeps its scope alive' });
    const stack = player.getByRole('list', { name: 'Call stack (stack)' });
    await expect(stack.getByRole('listitem')).toHaveCount(2);
    // A stack is drawn top first.
    await expect(stack.getByRole('listitem').first()).toHaveAccessibleName('makeCounter(), highlighted, inside Global');
    await expect(stack.getByRole('listitem').first()).toContainText('count = 0');
    await expect(player).toContainText('makeCounter runs and creates count.');
    await expect(player).toContainText('Step 1 / 2');

    await player.focus();
    await page.keyboard.press('ArrowRight');
    await expect(player).toContainText('Step 2 / 2');
    await expect(player).toContainText('makeCounter returns, but its scope lives on.');
    await expect(stack.getByRole('listitem')).toHaveCount(1);
    await expect(stack.getByRole('listitem')).toContainText('counter = fn');
    const kept = player.getByRole('list', { name: 'Kept alive' });
    await expect(kept.getByRole('listitem')).toHaveAccessibleName('makeCounter(), highlighted, inside Global');

    await player.getByRole('button', { name: 'Previous step' }).click();
    await expect(player).toContainText('Step 1 / 2');
    await expect(player.getByRole('list', { name: 'Kept alive' })).toHaveCount(0);
  });
});

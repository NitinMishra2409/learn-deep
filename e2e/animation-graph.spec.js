import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect } from './support/fixtures.js';

// The "graph" building block drawn in the Animation player.
const script = {
  title: 'git rebase main',
  block: 'graph',
  steps: [
    { directed: true, nodes: ['c1', 'c2', 'f1'], edges: [['c2', 'c1'], ['f1', 'c1']], pointers: { main: 'c2', feature: 'f1' }, highlight: [], caption: 'feature branched from c1.' },
    { directed: true, nodes: ['c1', 'c2', 'f1', "f1'"], edges: [['c2', 'c1'], ['f1', 'c1'], ["f1'", 'c2']], pointers: { main: 'c2', feature: "f1'" }, highlight: ["f1'"], caption: 'Rebase copies f1 onto c2.' },
  ],
};
const askFetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(script) } }] }), { status: 200 });

test.use({ appOptions: { setup: (root) => writeFile(join(root, '.env'), 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-key\n'), askFetch } });

test('draws a graph with edges and named pointers, and steps through it', async ({ page, goto }) => {
  await goto('/');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Ask' });
  await drawer.getByRole('button', { name: 'Animate', exact: true }).click();
  await drawer.getByRole('textbox', { name: 'What to animate' }).fill('animate git rebase');
  await drawer.getByRole('button', { name: 'Animate', exact: true }).last().click();

  const player = drawer.getByRole('region', { name: 'Animation: git rebase main' });
  const nodes = player.getByRole('list', { name: 'Graph nodes' }).getByRole('listitem');
  await expect(nodes).toHaveCount(3);
  await expect(player.getByRole('listitem', { name: 'Node c2, main' })).toBeVisible();
  await expect(player.getByRole('listitem', { name: 'Node f1, feature' })).toBeVisible();
  await expect(player.getByRole('listitem', { name: 'Edge f1 to c1' })).toBeAttached();
  await expect(player).toContainText('feature branched from c1.');
  await expect(player).toContainText('Step 1 / 2');

  await player.getByRole('button', { name: 'Next step' }).click();
  await expect(nodes).toHaveCount(4);
  await expect(player.getByRole('listitem', { name: "Node f1', highlighted, feature" })).toBeVisible();
  await expect(player.getByRole('listitem', { name: "Edge f1' to c2" })).toBeAttached();
  await expect(player).toContainText('Rebase copies f1 onto c2.');
  await expect(player).toContainText('Step 2 / 2');
  await expect(player.getByRole('button', { name: 'Next step' })).toHaveAttribute('aria-disabled', 'true');
  expect(await player.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  // Focus stays in the player on the last step, so the arrow keys still work without refocusing.
  await page.keyboard.press('ArrowLeft');
  await expect(player).toContainText('Step 1 / 2');
});

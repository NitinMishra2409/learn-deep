import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect } from './support/fixtures.js';

const drawer = (page) => page.getByRole('dialog', { name: 'Ask' });

test.describe('Tree animation', () => {
  const script = {
    title: 'Insert 6 into a BST',
    block: 'tree',
    steps: [
      { root: 'a', nodes: { a: { value: 8, left: 'b' }, b: { value: 3, right: 'c' }, c: { value: 5 } }, highlight: ['b'], caption: '6 is greater than 3, so go right.' },
      { root: 'a', nodes: { a: { value: 8, left: 'b' }, b: { value: 3, right: 'c' }, c: { value: 5, right: 'd' }, d: { value: 6 } }, highlight: ['d'], caption: '6 becomes the right child of 5.' },
    ],
  };
  const askFetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(script) } }] }), { status: 200 });
  test.use({ appOptions: { setup: (root) => writeFile(join(root, '.env'), 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-key\n'), askFetch } });

  test('draws the tree with highlights and steps through it as nodes are added', async ({ page, goto }) => {
    await goto('/');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).click();
    await drawer(page).getByRole('textbox', { name: 'What to animate' }).fill('animate BST insert');
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).last().click();

    const player = drawer(page).getByRole('region', { name: 'Animation: Insert 6 into a BST' });
    const tree = player.getByRole('list', { name: 'Tree' });
    await expect(tree.getByRole('listitem')).toHaveCount(3);
    await expect(tree.getByRole('listitem', { name: '8, root' })).toBeVisible();
    await expect(tree.getByRole('listitem', { name: '3, highlighted, left child of 8' })).toBeVisible();
    await expect(tree.getByRole('listitem', { name: '5, right child of 3' })).toBeVisible();
    await expect(player).toContainText('6 is greater than 3, so go right.');
    await expect(player).toContainText('Step 1 / 2');

    await player.getByRole('button', { name: 'Next step' }).click();
    await expect(player).toContainText('Step 2 / 2');
    await expect(player).toContainText('6 becomes the right child of 5.');
    await expect(tree.getByRole('listitem')).toHaveCount(4);
    await expect(tree.getByRole('listitem', { name: '6, highlighted, right child of 5' })).toBeVisible();
    await expect(tree.getByRole('listitem', { name: '3, left child of 8' })).toBeVisible();

    await player.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(player).toContainText('Step 1 / 2');
    await expect(tree.getByRole('listitem')).toHaveCount(3);
  });
});

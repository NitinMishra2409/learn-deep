import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect } from './support/fixtures.js';

const drawer = (page) => page.getByRole('dialog', { name: 'Ask' });

test.describe('Grid Animation', () => {
  const script = {
    title: 'Spiral walk of a 2 by 3 matrix',
    block: 'grid',
    steps: [
      { grid: [[1, 2, 3], [4, 5, 6]], pointers: { pos: [0, 0] }, highlight: [[0, 0]], caption: 'Start at the top-left corner.' },
      { grid: [[1, 2, 3], [4, 5, 6]], pointers: { pos: [0, 2] }, highlight: [[0, 0], [0, 1], [0, 2]], caption: 'Walk right along the top row.' },
    ],
  };
  const askFetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(script) } }] }), { status: 200 });
  test.use({ appOptions: { setup: (root) => writeFile(join(root, '.env'), 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-key\n'), askFetch } });

  test('draws the grid with pointers and highlights and steps through it', async ({ page, goto }) => {
    await goto('/');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).click();
    await drawer(page).getByRole('textbox', { name: 'What to animate' }).fill('animate matrix spiral traversal');
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).last().click();

    const player = drawer(page).getByRole('region', { name: 'Animation: Spiral walk of a 2 by 3 matrix' });
    const grid = player.getByRole('table', { name: 'Grid' });
    await expect(grid.getByRole('row')).toHaveCount(2);
    await expect(grid.getByRole('cell')).toHaveCount(6);
    await expect(grid.getByRole('cell', { name: 'Row 0, column 0: 1, highlighted, pos' })).toBeVisible();
    await expect(player).toContainText('Start at the top-left corner.');
    await expect(player).toContainText('Step 1 / 2');

    await player.getByRole('button', { name: 'Next step' }).click();
    await expect(player).toContainText('Walk right along the top row.');
    await expect(player).toContainText('Step 2 / 2');
    await expect(grid.getByRole('cell', { name: 'Row 0, column 2: 3, highlighted, pos' })).toBeVisible();
    await expect(grid.getByRole('cell', { name: 'Row 1, column 0: 4' })).toBeVisible();
    await player.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(player).toContainText('Step 1 / 2');
  });
});

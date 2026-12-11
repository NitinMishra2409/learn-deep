import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect } from './support/fixtures.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), data);
};
const drawer = (page) => page.getByRole('dialog', { name: 'Ask' });

test.describe('Animations from This Problem', () => {
  const script = {
    title: 'Nested loops', block: 'array',
    steps: [{ array: [1, 2, 3], pointers: { i: 0 }, highlight: [0], caption: 'Row 1 prints one star.' }],
  };
  const systems = [];
  const askFetch = async (url, options) => {
    systems.push(JSON.parse(options.body).messages[0].content);
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(script) } }] }), { status: 200 });
  };
  test.use({ appOptions: { setup: (root) => put(root, '.env', 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-key\n'), askFetch } });

  test('send the Problem, so an unsolved Problem gets a Topic-only Animation', async ({ page, goto }) => {
    await goto('/problem?id=right-triangle');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await drawer(page).getByRole('tab', { name: 'This Problem' }).click();
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).click();
    await drawer(page).getByRole('textbox', { name: 'What to animate' }).fill('animate nested loops');
    await drawer(page).getByRole('button', { name: 'Animate', exact: true }).last().click();
    await expect(drawer(page).getByRole('region', { name: 'Animation: Nested loops' })).toBeVisible();
    expect(systems.at(-1)).toContain('Loop pattern printing');
    expect(systems.at(-1)).toMatch(/never use the Problem's input/);
    expect(systems.at(-1)).not.toContain('right triangle of n rows');
  });
});

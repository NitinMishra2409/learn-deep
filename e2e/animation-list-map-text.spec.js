import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect } from './support/fixtures.js';

// Linked list, hash map and text blocks (#76) drawn in the Animation player from a stubbed NVIDIA reply.
const nodes = [{ id: 'a', value: 1 }, { id: 'b', value: 2 }];
const scripts = {
  'animate reversing a linked list': {
    title: 'Reverse a linked list',
    block: 'linked-list',
    steps: [
      { nodes, next: { a: 'b', b: null }, pointers: { head: 'a', curr: 'a' }, highlight: ['a'], caption: 'Start at the head.' },
      { nodes, next: { a: null, b: 'a' }, pointers: { head: 'b' }, highlight: ['b'], caption: 'b is the new head.' },
    ],
  },
  'animate a hash map collision': {
    title: 'A hash map collision',
    block: 'hash-map',
    steps: [
      { buckets: [['apple'], [], ['kiwi']], highlight: [], caption: 'Three buckets, two keys.' },
      { buckets: [['apple', 'plum'], [], ['kiwi']], highlight: [0], caption: 'plum joins the chain in bucket 0.' },
    ],
  },
  'animate solving a linear congruence': {
    title: 'Solve 3x ≡ 4 (mod 7)',
    block: 'text',
    steps: [
      { lines: ['3x ≡ 4 (mod 7)'], highlight: [0], caption: 'Find the inverse of 3.' },
      { lines: ['3x ≡ 4 (mod 7)', 'x ≡ 6 (mod 7)'], highlight: [1], caption: 'Multiply both sides by 5.' },
    ],
  },
};
const askFetch = async (url, options) => {
  const script = scripts[JSON.parse(options.body).messages.at(-1).content];
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(script) } }] }), { status: 200 });
};

const drawer = (page) => page.getByRole('dialog', { name: 'Ask' });
const animate = async (page, goto, request, title) => {
  await goto('/');
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await drawer(page).getByRole('button', { name: 'Animate', exact: true }).click();
  await drawer(page).getByRole('textbox', { name: 'What to animate' }).fill(request);
  await drawer(page).getByRole('button', { name: 'Animate', exact: true }).last().click();
  return drawer(page).getByRole('region', { name: `Animation: ${title}` });
};

test.use({ appOptions: { setup: (root) => writeFile(join(root, '.env'), 'SARVAM_API_KEY=k\nNVIDIA_API_KEY=test-only-key\n'), askFetch } });

test('draws a linked list with its links and pointers, step by step', async ({ page, goto }) => {
  const player = await animate(page, goto, 'animate reversing a linked list', 'Reverse a linked list');
  const list = player.getByRole('list', { name: 'Linked list' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem', { name: 'Node 1, next 2, highlighted, head, curr' })).toBeVisible();
  await expect(player).toContainText('Start at the head.');
  await player.getByRole('button', { name: 'Next step' }).click();
  await expect(player).toContainText('Step 2 / 2');
  await expect(list.getByRole('listitem', { name: 'Node 1, next null' })).toBeVisible();
  await expect(list.getByRole('listitem', { name: 'Node 2, next 1, highlighted, head' })).toBeVisible();
});

test('draws hash map buckets with their chains, step by step', async ({ page, goto }) => {
  const player = await animate(page, goto, 'animate a hash map collision', 'A hash map collision');
  const map = player.getByRole('list', { name: 'Hash map' });
  await expect(map.getByRole('listitem', { name: /^Bucket/ })).toHaveCount(3);
  await expect(map.getByRole('listitem', { name: 'Bucket 1: empty' })).toBeVisible();
  await player.focus();
  await page.keyboard.press('ArrowRight');
  await expect(player).toContainText('plum joins the chain in bucket 0.');
  await expect(map.getByRole('listitem', { name: 'Bucket 0: apple, plum, highlighted' })).toBeVisible();
});

test('draws free text and equations line by line, step by step', async ({ page, goto }) => {
  const player = await animate(page, goto, 'animate solving a linear congruence', 'Solve 3x ≡ 4 (mod 7)');
  const lines = player.getByRole('list', { name: 'Working' });
  await expect(lines.getByRole('listitem')).toHaveCount(1);
  await player.getByRole('button', { name: 'Play' }).click();
  await expect(player).toContainText('Step 2 / 2', { timeout: 5000 });
  await expect(lines.getByRole('listitem')).toHaveCount(2);
  await expect(lines.getByRole('listitem', { name: 'x ≡ 6 (mod 7), highlighted' })).toBeVisible();
});

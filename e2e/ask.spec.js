import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect } from './support/fixtures.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), typeof data === 'string' ? data : JSON.stringify(data));
};
const problemFile = (root) => put(root, 'content/dsa/loops/problems/right-triangle.json', {
  title: 'Right triangle of stars', kind: 'project',
  statement: Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1}: print a right triangle of stars.`).join('\n\n'),
  solution: 'the answer',
});

// A provider stub: never a real API. Records what the server would have sent.
function stub() {
  const calls = [];
  const askFetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, system: body.messages[0].content, last: body.messages.at(-1).content });
    return new Response(JSON.stringify({ choices: [{ message: { content: `Stub answer to: ${body.messages.at(-1).content}` } }] }), { status: 200 });
  };
  return { calls, askFetch };
}
const configured = (extra) => async (root) => {
  await problemFile(root);
  await put(root, '.env', 'SARVAM_API_KEY=test-only-key\n');
  await extra?.(root);
};

const pill = (page) => page.getByRole('status', { name: 'Ask mode' });
const drawer = (page) => page.getByRole('dialog', { name: 'Ask' });
const askButton = (page) => page.getByRole('button', { name: 'Ask', exact: true });

test.describe('General Ask (no Problem)', () => {
  const s = stub();
  test.use({ appOptions: { setup: configured(), askFetch: s.askFetch } });

  test('opens on every route with Ctrl+J or the Top Bar button, returns focus, and persists the exchange log', async ({ page, goto }) => {
    await goto('/');
    await askButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(drawer(page)).toBeVisible();
    // Outside a Problem there are no Context Tabs; it is General Ask in Full Answer Mode.
    await expect(drawer(page).getByRole('tab')).toHaveCount(0);
    await expect(pill(page)).toContainText('Full Answer Mode');
    await expect(drawer(page).getByRole('log', { name: 'Ask exchanges' })).toContainText('No General Ask questions yet');

    await drawer(page).getByRole('textbox', { name: 'Your question' }).fill('What is a hash map?');
    await drawer(page).getByRole('button', { name: 'Send question' }).click();
    await expect(drawer(page).getByRole('log')).toContainText('Stub answer to: What is a hash map?');
    expect(s.calls.at(-1).system).not.toContain('Problem:');
    expect(s.calls.at(-1).system).toContain('full answers');

    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();
    await expect(askButton(page)).toBeFocused();

    // Ctrl+J toggles on every route, and the log is reloaded from the server.
    for (const path of ['/', '/review', '/tracks/dsa']) {
      await goto(path);
      await expect(askButton(page)).toBeVisible();
      await page.keyboard.press('Control+j');
      await expect(drawer(page)).toBeVisible();
      await expect(drawer(page).getByRole('log')).toContainText('What is a hash map?');
      await expect(drawer(page).getByRole('log')).toContainText('Stub answer to: What is a hash map?');
      await page.keyboard.press('Control+j');
      await expect(drawer(page)).toBeHidden();
    }
  });
});

test.describe('unconfigured provider', () => {
  test.use({ appOptions: { setup: problemFile, askFetch: () => { throw new Error('No provider call without a key'); } } });

  test('shows the setup card with Add keys and disables submission', async ({ page, goto }) => {
    await goto('/');
    await askButton(page).click();
    const card = drawer(page).getByRole('region', { name: 'Ask setup' });
    await expect(card.getByRole('button', { name: 'Add keys' })).toBeVisible();
    await expect(card).not.toContainText('.env');
    await expect(drawer(page).getByRole('textbox', { name: 'Your question' })).toBeDisabled();
    await expect(drawer(page).getByRole('button', { name: 'Send question' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();
  });
});

test.describe('Ask inside a Problem', () => {
  const s = stub();
  test.use({ appOptions: { setup: configured(), askFetch: s.askFetch } });

  test('drawer keeps scroll position and unsaved Attempt text', async ({ page, goto }) => {
    await page.setViewportSize({ width: 800, height: 700 });
    await goto('/problem?id=right-triangle');
    const tabs = page.getByRole('tablist', { name: 'Workspace sections' });
    await tabs.getByRole('tab', { name: 'Attempt' }).click();
    await page.getByRole('button', { name: 'Start Attempt' }).click();
    const idea = page.getByLabel('First Idea');
    await idea.fill('typed but maybe not saved');
    await tabs.getByRole('tab', { name: 'Statement' }).click();
    await page.mouse.wheel(0, 900);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    const before = await page.evaluate(() => window.scrollY);

    await page.keyboard.press('Control+j');
    await expect(drawer(page)).toBeVisible();
    await page.keyboard.press('Control+j');
    await expect(drawer(page)).toBeHidden();
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await tabs.getByRole('tab', { name: 'Attempt' }).click();
    await expect(idea).toHaveValue('typed but maybe not saved');
  });

  test('Context Tabs and the Mode Pill follow the First Idea gate, Hint Mode and Full Answer Mode', async ({ page, app, goto }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto('/problem?id=right-triangle');
    await page.getByRole('button', { name: 'Start Attempt' }).click();

    await askButton(page).click();
    await expect(drawer(page).getByRole('tab')).toHaveText(['This Problem', 'General Ask']);
    await expect(drawer(page).getByRole('tab', { name: 'This Problem' })).toHaveAttribute('aria-selected', 'true');
    await expect(pill(page)).toContainText('Write your First Idea first');
    await expect(drawer(page).getByRole('button', { name: 'Send question' })).toBeDisabled();
    expect(s.calls).toHaveLength(0);

    // General Ask is outside the Attempt flow.
    await drawer(page).getByRole('tab', { name: 'General Ask' }).click();
    await expect(pill(page)).toContainText('Full Answer Mode');
    await drawer(page).getByRole('textbox', { name: 'Your question' }).fill('General: what is Big-O?');
    await drawer(page).getByRole('button', { name: 'Send question' }).click();
    await expect(drawer(page).getByRole('log')).toContainText('Stub answer to: General: what is Big-O?');
    expect((await app.getJson('/api/ask')).exchanges).toHaveLength(1);
    expect((await app.getJson('/api/ask?problemId=right-triangle')).exchanges).toHaveLength(0);

    // One click jumps to the First Idea field and closes the drawer.
    await drawer(page).getByRole('tab', { name: 'This Problem' }).click();
    await drawer(page).getByRole('button', { name: 'Jump to First Idea' }).click();
    await expect(drawer(page)).toBeHidden();
    await expect(page.getByLabel('First Idea')).toBeFocused();
    await page.getByLabel('First Idea').fill('Nested loops');

    // Live state: the open drawer switches to Hint Mode as soon as a First Idea exists.
    await page.keyboard.press('Control+j');
    await expect(pill(page)).toContainText('Hint Mode · Guiding questions only');
    await drawer(page).getByRole('textbox', { name: 'Your question' }).fill('Where do I start?');
    await drawer(page).getByRole('button', { name: 'Send question' }).click();
    await expect(drawer(page).getByRole('log')).toContainText('Stub answer to: Where do I start?');
    expect(s.calls.at(-1).system).toContain('hints and guiding questions only');
    expect(s.calls.at(-1).system).toContain('Problem: Right triangle of stars');
    await expect(drawer(page).getByRole('log')).not.toContainText('Big-O');
    await drawer(page).getByRole('tab', { name: 'General Ask' }).click();
    await expect(drawer(page).getByRole('log')).toContainText('Big-O');
    await expect(drawer(page).getByRole('log')).not.toContainText('Where do I start?');
    await page.keyboard.press('Escape');

    // Write a Wrong Path and close the Attempt: the gate opens and Ask becomes Full Answer Mode.
    const form = page.getByRole('form', { name: 'Add a Wrong Path' });
    await form.getByRole('textbox').first().fill('One loop');
    await form.getByRole('textbox').nth(1).fill('Cannot make rows');
    await form.getByRole('button', { name: 'Add Wrong Path' }).click();
    await page.getByRole('button', { name: 'Finish Attempt' }).click();
    await expect(page.getByRole('button', { name: 'Start Attempt' })).toBeVisible();

    await page.keyboard.press('Control+j');
    await expect(pill(page)).toContainText('Full Answer Mode');
    await drawer(page).getByRole('textbox', { name: 'Your question' }).fill('Show me the solution');
    await drawer(page).getByRole('button', { name: 'Send question' }).click();
    await expect(drawer(page).getByRole('log')).toContainText('Stub answer to: Show me the solution');
    expect(s.calls.at(-1).system).toContain('full answers');
  });
});

const setupDialog = (page) => page.getByRole('dialog', { name: 'Set up Ask' });

test.describe('Ask setup dialog', () => {
  const s = stub();
  test.use({ appOptions: { askSetup: true, setup: problemFile, askFetch: s.askFetch } });

  test('shows on first load, and Save turns Ask and voice on without a restart', async ({ page, app, goto }) => {
    await goto('/');
    const dialog = setupDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Provider')).toBeFocused();
    await expect(dialog.getByLabel('API key')).toHaveAttribute('type', 'password');
    await expect(dialog.getByLabel(/Deepgram key/)).toHaveAttribute('type', 'password');
    await dialog.getByLabel('Provider').selectOption({ label: 'NVIDIA' });
    await dialog.getByLabel('API key').fill('test-only-nvidia-key');
    await dialog.getByLabel(/Deepgram key/).fill('test-only-deepgram-key');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    const env = await readFile(`${app.root}/.env`, 'utf8');
    expect(env).toContain('ASK_PROVIDER=nvidia\nNVIDIA_API_KEY=test-only-nvidia-key\nDEEPGRAM_API_KEY=test-only-deepgram-key');
    expect(await page.content()).not.toContain('test-only-nvidia-key');

    await askButton(page).click();
    await expect(drawer(page).getByRole('region', { name: 'Ask setup' })).toHaveCount(0);
    await expect(drawer(page).getByRole('button', { name: 'Speak' })).toBeVisible();
    await drawer(page).getByRole('textbox', { name: 'Your question' }).fill('What is a stack?');
    await drawer(page).getByRole('button', { name: 'Send question' }).click();
    await expect(drawer(page).getByRole('log')).toContainText('Stub answer to: What is a stack?');
    expect(s.calls.at(-1).url).toContain('nvidia.com');

    await page.reload();
    await expect(askButton(page)).toBeVisible();
    await expect(setupDialog(page)).toHaveCount(0);
  });

  test('Escape skips it for good; the drawer\'s Add keys reopens it while Ask stays off', async ({ page, app, goto }) => {
    await goto('/');
    await expect(setupDialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(setupDialog(page)).toBeHidden();
    await expect.poll(() => readFile(`${app.root}/data/ask-setup.json`, 'utf8').catch(() => '')).toContain('"skipped": true');
    await page.reload();
    await expect(askButton(page)).toBeVisible();
    await expect(setupDialog(page)).toHaveCount(0);

    await askButton(page).click();
    await expect(drawer(page).getByRole('textbox', { name: 'Your question' })).toBeDisabled();
    await drawer(page).getByRole('button', { name: 'Add keys' }).click();
    await expect(setupDialog(page)).toBeVisible();
    await expect(setupDialog(page).getByLabel('Provider')).toBeFocused();
    await setupDialog(page).getByRole('button', { name: 'Skip' }).click();
    await expect(setupDialog(page)).toBeHidden();
    await expect(drawer(page).getByRole('textbox', { name: 'Your question' })).toBeDisabled();
  });
});

test.describe('a checkout that already has a .env key', () => {
  test.use({ appOptions: { askSetup: true, setup: configured(), askFetch: stub().askFetch } });

  test('never sees the setup dialog', async ({ page, app, goto }) => {
    await goto('/');
    await expect.poll(() => app.getJson('/api/ask/settings')).toMatchObject({ hasKey: true });
    await askButton(page).click();
    await expect(drawer(page)).toBeVisible();
    await expect(setupDialog(page)).toHaveCount(0);
  });
});

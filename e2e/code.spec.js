import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect } from './support/fixtures.js';
import { codeText, editorOf, setCode } from './support/editor.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), JSON.stringify(data));
};
const readAttempt = async (root, id) => JSON.parse(await readFile(join(root, 'data/attempts/right-triangle', `${id}.json`), 'utf8'));
const attempt = (id, extra = {}) => ({
  id, problemId: 'right-triangle', status: 'open', createdAt: '2026-12-05T10:00:00.000Z', updatedAt: '2026-12-05T10:00:00.000Z', closedAt: null,
  firstIdea: '', wrongPaths: [], workingApproach: '', alternativeSolutions: [], ...extra,
});

const STATEMENT = 'Print a right triangle of stars.\n\nExample\nInput:\n3\nOutput:\n*\n**\n***\n';
const GOOD = '#include <iostream>\nint main() { int n; std::cin >> n; for (int i = 1; i <= n; i++) { for (int j = 0; j < i; j++) std::cout << "*"; std::cout << "\\n"; } }\n';
const WRONG = '#include <iostream>\nint main() { std::cout << "x\\n"; }\n';
const BROKEN = '#include <iostream>\nint main() { this_does_not_exist(); }\n';
const HIDDEN_INPUT = 'SECRETINPUT';
const HIDDEN_EXPECTED = 'SECRETEXPECTED';

const content = (extra) => async (root) => {
  await put(root, 'content/dsa/loops/problems/right-triangle.json', {
    title: 'Right triangle of stars', kind: 'code', statement: STATEMENT,
    solution: 'The answer.',
    tests: [
      { input: '3\n', expected: '*\n**\n***\n' },
      { input: `4 ${HIDDEN_INPUT}\n`, expected: `****\n${HIDDEN_EXPECTED}\n`, hidden: true },
    ],
  });
  await extra?.(root);
};

const PROBLEM = '/problem?id=right-triangle';
const runResult = (page) => page.getByRole('region', { name: 'Run result' }).or(page.locator('section[aria-label="Run result"]'));
test.use({ viewport: { width: 1280, height: 900 } });

test.describe('CodeMirror editor', () => {
  test.use({ appOptions: { setup: content((root) => put(root, 'data/attempts/right-triangle/a1.json', attempt('a1', { firstIdea: 'loops' }))) } });

  test('mounts a C++ editor with line numbers, the starter template and 4-space Tab / Shift+Tab; Escape releases focus', async ({ page, goto }) => {
    await goto(PROBLEM);
    const editor = editorOf(page);
    await expect(editor).toBeVisible();
    await expect(page.locator('.cm-lineNumbers')).toBeVisible();
    expect(await codeText(page)).toContain('int main()');

    await setCode(page, 'int x;');
    await page.keyboard.press('Home');
    await page.keyboard.press('Tab');
    expect(await codeText(page)).toBe('    int x;');
    await page.keyboard.press('Tab');
    expect(await codeText(page)).toBe('        int x;');
    await page.keyboard.press('Shift+Tab');
    expect(await codeText(page)).toBe('    int x;');

    // Syntax highlighting: keyword and plain text get different colours.
    await setCode(page, 'int x = 1; // note');
    const colours = await page.locator('.cm-line span').evaluateAll((spans) => new Set(spans.map((s) => getComputedStyle(s).color)).size);
    expect(colours).toBeGreaterThan(1);

    // Bracket matching marks the partner bracket.
    await setCode(page, 'int f() { return (1); }');
    await page.keyboard.press('Home');
    await page.keyboard.press('Control+ArrowRight');
    await page.keyboard.press('Control+ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.cm-matchingBracket')).not.toHaveCount(0);

    // Escape never traps keyboard users.
    await editor.click();
    await expect(editor).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(editor).not.toBeFocused();
    await page.keyboard.press('Tab');
    await expect(editor).not.toBeFocused();
  });

  test('follows the Warm Obsidian / Warm Paper theme', async ({ page, goto }) => {
    await goto(PROBLEM);
    const surface = () => page.locator('.cm-editor').evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(editorOf(page)).toBeVisible();
    const dark = await surface();
    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    await expect.poll(surface).not.toBe(dark);
    const light = await surface();
    // Light Paper is a light colour: every channel is bright.
    expect((light.match(/\d+/g) ?? []).slice(0, 3).every((n) => Number(n) > 200)).toBe(true);
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect.poll(surface).toBe(dark);
  });
});

test.describe('restoring code', () => {
  test.use({
    appOptions: {
      setup: content((root) => put(root, 'data/attempts/right-triangle/a1.json', attempt('a1', {
        firstIdea: 'loops', runs: [{ at: '2026-12-05T10:01:00.000Z', code: '// older run\n', input: null, verdict: 'wrong', compileOutput: '', cases: [] }, { at: '2026-12-05T10:02:00.000Z', code: '// latest run\nint main() {}\n', input: null, verdict: 'wrong', compileOutput: '', cases: [] }],
      }))),
    },
  });

  test('the open Attempt\'s latest run code comes back after a reload', async ({ page, goto }) => {
    await goto(PROBLEM);
    await expect(editorOf(page)).toBeVisible();
    expect(await codeText(page)).toBe('// latest run\nint main() {}\n');
  });
});

test.describe('First Idea First soft gate', () => {
  test.use({ appOptions: { setup: content((root) => put(root, 'data/attempts/right-triangle/a1.json', attempt('a1'))) } });

  test('an empty First Idea keeps focus on First Idea and gates the runner until one is written', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    const firstIdea = page.getByRole('textbox', { name: 'First Idea', exact: true });
    await expect(page.getByText('First Idea First', { exact: true })).toBeVisible();
    await expect(firstIdea).toBeFocused();
    await expect(page.getByRole('button', { name: 'Run test cases' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Run on custom input' })).toHaveCount(0);

    // The run shortcut meets the gate: it does not run, it takes you to First Idea.
    await setCode(page, GOOD);
    await page.keyboard.press('Control+Enter');
    await expect(firstIdea).toBeFocused();
    await expect(runResult(page)).toHaveCount(0);
    expect((await readAttempt(app.root, 'a1')).runs ?? []).toEqual([]);

    // Writing a First Idea clears the nudge by itself and keeps what was typed.
    await firstIdea.fill('Two nested loops');
    await expect(page.getByText('First Idea First', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Run test cases' })).toBeVisible();
    expect(await codeText(page)).toBe(GOOD);
  });

  test('the explicit override lets the learner run without a First Idea', async ({ page, goto }) => {
    await goto(PROBLEM);
    await page.getByRole('button', { name: 'Run without a First Idea' }).click();
    await expect(page.getByText('First Idea First', { exact: true })).toHaveCount(0);
    await setCode(page, GOOD);
    await page.getByRole('button', { name: 'Run test cases' }).click();
    await expect(page.getByRole('heading', { name: 'Wrong answer' })).toBeVisible({ timeout: 30000 });
  });

  test('"Write my First Idea" focuses the notebook field', async ({ page, goto }) => {
    await goto(PROBLEM);
    await page.getByRole('textbox', { name: 'Custom input' }).focus();
    await page.getByRole('button', { name: 'Write my First Idea' }).click();
    await expect(page.getByRole('textbox', { name: 'First Idea', exact: true })).toBeFocused();
  });
});

test.describe('without an Attempt', () => {
  test.use({ appOptions: { setup: content() } });

  test('the gate starts an Attempt and lands on First Idea', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    await expect(page.getByText('First Idea First', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Write my First Idea' }).click();
    await expect(page.getByRole('textbox', { name: 'First Idea', exact: true })).toBeFocused();
    const list = await app.getJson('/api/problems/right-triangle/attempts');
    expect(list).toHaveLength(1);
  });
});

test.describe('Capture with no Attempt yet', () => {
  test.use({ appOptions: { setup: content() } });

  test('after the override, capturing a failure starts the Attempt and focuses Why it fails', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    await page.getByRole('button', { name: 'Run without a First Idea' }).click();
    await setCode(page, WRONG);
    await page.keyboard.press('Meta+Enter');
    const result = page.locator('section[aria-label="Run result"]');
    await expect(result.getByRole('heading', { name: 'Wrong answer' })).toBeVisible({ timeout: 30000 });
    await result.getByRole('button', { name: 'Capture as Wrong Path (Case 1)' }).click();
    await expect(page.getByRole('form', { name: 'Add a Wrong Path' }).getByLabel('Why it fails (required)')).toBeFocused();
    expect(await app.getJson('/api/problems/right-triangle/attempts')).toHaveLength(1);
  });
});

test.describe('running code', () => {
  test.use({ appOptions: { setup: content((root) => put(root, 'data/attempts/right-triangle/a1.json', attempt('a1', { firstIdea: 'loops' }))) } });

  test('Ctrl+Enter runs the authored tests and shows a summary; hidden inputs and expected output never appear', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    await setCode(page, GOOD);
    const response = page.waitForResponse((r) => r.url().endsWith('/run') && r.request().method() === 'POST');
    await page.keyboard.press('Control+Enter');
    const body = await (await response).text();
    expect(body).not.toContain(HIDDEN_INPUT);
    expect(body).not.toContain(HIDDEN_EXPECTED);

    await expect(page.getByRole('heading', { name: 'Wrong answer' })).toBeVisible({ timeout: 30000 });
    const result = page.locator('section[aria-label="Run result"]');
    await expect(result).toContainText('1 of 2 cases passed (1 hidden)');
    await expect(result).toContainText('Case 1: Pass');
    await expect(result).toContainText('Hidden case 2: Wrong answer');
    await expect(result).toContainText('input and expected output are not shown');
    await expect(page.locator('body')).not.toContainText(HIDDEN_INPUT);
    await expect(page.locator('body')).not.toContainText(HIDDEN_EXPECTED);
    expect((await readAttempt(app.root, 'a1')).runs).toHaveLength(1);
  });

  test('Ctrl+Shift+Enter runs the custom input, which "Use as input" can fill from a statement example', async ({ page, goto }) => {
    await goto(PROBLEM);
    await page.getByRole('button', { name: 'Use Input example in the runner' }).click();
    await expect(page.getByRole('textbox', { name: 'Custom input' })).toHaveValue('3\n');
    await setCode(page, GOOD);
    await page.keyboard.press('Control+Shift+Enter');
    const result = page.locator('section[aria-label="Run result"]');
    await expect(result.getByRole('heading', { name: 'Ran' })).toBeVisible({ timeout: 30000 });
    await expect(result).toContainText('Ran on your custom input');
    await expect(result.getByText('Output', { exact: true })).toBeVisible();
    await expect(result.locator('pre').filter({ hasText: /^\*\n\*\*\n\*\*\*/ })).toBeVisible();
    // Neither shortcut types a newline into the code.
    expect(await codeText(page)).toBe(GOOD);
  });

  test('the custom input box takes the same shortcuts', async ({ page, goto }) => {
    await goto(PROBLEM);
    await setCode(page, GOOD);
    const input = page.getByRole('textbox', { name: 'Custom input' });
    await input.fill('2\n');
    await input.press('Control+Shift+Enter');
    await expect(page.locator('section[aria-label="Run result"]').getByRole('heading', { name: 'Ran' })).toBeVisible({ timeout: 30000 });
    await input.press('Control+Enter');
    await expect(page.getByRole('heading', { name: 'Wrong answer' })).toBeVisible({ timeout: 30000 });
  });

  test('a failing visible case expands into an Input / Expected / Your output diff', async ({ page, goto }) => {
    await goto(PROBLEM);
    await setCode(page, WRONG);
    await page.getByRole('button', { name: 'Run test cases' }).click();
    const result = page.locator('section[aria-label="Run result"]');
    await expect(result.getByRole('heading', { name: 'Wrong answer' })).toBeVisible({ timeout: 30000 });
    const toggle = result.getByRole('button', { name: /Case 1: Wrong answer/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const diff = result.getByRole('group', { name: 'Expected and your output' });
    await expect(diff).toContainText('Expected');
    await expect(diff).toContainText('Your output');
    await expect(diff).toContainText('***');
    await expect(diff).toContainText('x');
    await toggle.click();
    await expect(diff).toHaveCount(0);
  });
});

test.describe('Capture as Wrong Path', () => {
  test.use({ appOptions: { setup: content((root) => put(root, 'data/attempts/right-triangle/a1.json', attempt('a1', { firstIdea: 'loops' }))) } });

  test('a compile error is captured with the exact source that ran; later edits never change it', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    await setCode(page, BROKEN);
    await page.getByRole('button', { name: 'Run test cases' }).click();
    const result = page.locator('section[aria-label="Run result"]');
    await expect(result.getByRole('heading', { name: 'Compile error' })).toBeVisible({ timeout: 30000 });
    await expect(result).toContainText('this_does_not_exist');

    await result.getByRole('button', { name: 'Capture as Wrong Path' }).click();
    const form = page.getByRole('form', { name: 'Add a Wrong Path' });
    await expect(form.getByLabel('Why it fails (required)')).toBeFocused();
    await expect(form.getByRole('group', { name: 'Runner evidence' })).toContainText('this_does_not_exist');

    // Editing the editor afterwards leaves the captured evidence alone.
    await setCode(page, GOOD);
    await expect(form.getByRole('group', { name: 'Runner evidence' })).toContainText('this_does_not_exist');
    await form.getByLabel('Why it fails (required)').fill('Called a function I never declared');
    await form.getByRole('button', { name: 'Add Wrong Path' }).click();
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).wrongPaths.length).toBe(1);
    const saved = (await readAttempt(app.root, 'a1')).wrongPaths[0];
    expect(saved.code).toBe(BROKEN);
    expect(saved.failingCase.verdict).toBe('compile-error');
    expect(saved.failingCase.compileOutput).toContain('this_does_not_exist');

    // Edit the saved Wrong Path's text: evidence stays.
    await page.getByRole('button', { name: 'Edit Wrong Path 1' }).click();
    await page.getByRole('listitem', { name: 'Wrong Path 1' }).getByRole('textbox', { name: /why/i }).fill('Undeclared function');
    await page.getByRole('button', { name: /^Save/ }).click();
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).wrongPaths[0].whyItFails).toBe('Undeclared function');
    expect((await readAttempt(app.root, 'a1')).wrongPaths[0].code).toBe(BROKEN);
  });

  test('a failing hidden case can be captured without revealing it', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    await setCode(page, GOOD);
    await page.getByRole('button', { name: 'Run test cases' }).click();
    const result = page.locator('section[aria-label="Run result"]');
    await expect(result.getByRole('heading', { name: 'Wrong answer' })).toBeVisible({ timeout: 30000 });
    await result.getByRole('button', { name: 'Capture as Wrong Path (Hidden case 2)' }).click();
    const form = page.getByRole('form', { name: 'Add a Wrong Path' });
    await expect(form.getByLabel('Why it fails (required)')).toBeFocused();
    await expect(form.getByRole('group', { name: 'Runner evidence' })).toContainText('hidden case, input not shown');
    await form.getByLabel('Why it fails (required)').fill('The hidden case disagrees');
    await form.getByRole('button', { name: 'Add Wrong Path' }).click();
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).wrongPaths.length).toBe(1);
    const saved = (await readAttempt(app.root, 'a1')).wrongPaths[0];
    expect(saved.failingCase).toEqual({ verdict: 'wrong', hidden: true });
    expect(saved.code).toBe(GOOD);
    expect(JSON.stringify(saved)).not.toContain(HIDDEN_EXPECTED);
  });

  test('a failing visible case is captured with its case and the code that ran', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    await setCode(page, WRONG);
    await page.getByRole('button', { name: 'Run test cases' }).click();
    const result = page.locator('section[aria-label="Run result"]');
    await expect(result.getByRole('heading', { name: 'Wrong answer' })).toBeVisible({ timeout: 30000 });
    await result.getByRole('button', { name: 'Capture as Wrong Path (Case 1)' }).click();
    const form = page.getByRole('form', { name: 'Add a Wrong Path' });
    await expect(form.getByLabel('Why it fails (required)')).toBeFocused();
    await form.getByLabel('Why it fails (required)').fill('Ignores n');
    await form.getByRole('button', { name: 'Add Wrong Path' }).click();
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).wrongPaths.length).toBe(1);
    const saved = (await readAttempt(app.root, 'a1')).wrongPaths[0];
    expect(saved.code).toBe(WRONG);
    expect(saved.failingCase).toMatchObject({ verdict: 'wrong', input: '3\n', expected: '*\n**\n***\n', actual: 'x\n' });
  });
});

test.describe('tiled layout', () => {
  test.use({ appOptions: { setup: content((root) => put(root, 'data/attempts/right-triangle/a1.json', attempt('a1', { firstIdea: 'loops' }))) } });

  test('the editor fits a half-screen window and keeps its code across tab switches', async ({ page, goto }) => {
    await page.setViewportSize({ width: 800, height: 700 });
    await goto(PROBLEM);
    const tabs = page.getByRole('tablist', { name: 'Workspace sections' });
    await tabs.getByRole('tab', { name: 'Tools' }).click();
    await setCode(page, GOOD);
    await tabs.getByRole('tab', { name: 'Statement' }).click();
    await tabs.getByRole('tab', { name: 'Tools' }).click();
    expect(await codeText(page)).toBe(GOOD);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    // "Use as input" jumps to the Tools tab.
    await tabs.getByRole('tab', { name: 'Statement' }).click();
    await page.getByRole('button', { name: 'Use Input example in the runner' }).click();
    await expect(tabs.getByRole('tab', { name: 'Tools' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('textbox', { name: 'Custom input' })).toHaveValue('3\n');
  });
});

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect } from './support/fixtures.js';
import { setCode } from './support/editor.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), JSON.stringify(data));
};
const attemptFile = (root, id, problem = 'right-triangle') => join(root, 'data/attempts', problem, `${id}.json`);
const readAttempt = async (root, id, problem) => JSON.parse(await readFile(attemptFile(root, id, problem), 'utf8'));
const attempt = (id, extra = {}) => ({
  id, problemId: 'right-triangle', status: 'open', createdAt: '2026-12-05T10:00:00.000Z', updatedAt: '2026-12-05T10:00:00.000Z', closedAt: null,
  firstIdea: '', wrongPaths: [], workingApproach: '', alternativeSolutions: [], ...extra,
});
const failingCase = { verdict: 'wrong', input: '3\n', expected: '*\n**\n***\n', actual: '***\n', error: '' };
const evidenceWp = { description: 'Print n stars each row', whyItFails: 'Rows must grow', code: 'int main() { return 0; }', failingCase };

const STATEMENT = [
  'Print a right triangle of stars.',
  '',
  'Input: one integer n, 1 <= n <= 9.',
  'Output: n rows.',
  '',
  'Example',
  'Input:',
  '3',
  'Output:',
  '*',
  '**',
  '***',
  '',
  'Checkpoint: predict the output for n=2 before coding.',
  '',
  'Tasks',
  '1. Trace n=1.',
  '2. Trace n=3.',
  '',
  'Run it with:',
  'git status --short',
  '',
  'HTML is literal here: <script>window.__pwned = 1</script> and <img src=x onerror="window.__pwned = 2">',
  '',
  'AVeryLongUnbrokenTokenThatShouldNeverCauseHorizontalScrollingAcrossTheWholePage'.repeat(3),
].join('\n');

const content = async (root) => {
  await put(root, 'content/dsa/loops/problems/right-triangle.json', {
    title: 'Right triangle of stars', kind: 'code', statement: STATEMENT,
    solution: '#include <iostream>\nint main() { /* the answer */ }\n\n// Alternative Solution: recursion',
    tests: [{ input: '3\n', expected: '*\n**\n***\n' }],
  });
  await put(root, 'content/dsa/loops/problems/project-one.json', { title: 'Profile page', kind: 'project', statement: 'Build a page.' });
  await put(root, 'content/dsa/loops/problems/drill-one.json', { title: 'Stage a file', kind: 'drill', statement: 'Stage one file.', setup: { files: { 'a.txt': 'x' }, gitInit: true } });
  await put(root, 'content/dsa/loops/problems/math-one.json', { title: 'Divisibility', kind: 'math', statement: 'Does 6 divide 84?' });
};
const withAttempts = (extra) => async (root) => { await content(root); await extra?.(root); };

const PROBLEM = '/problem?id=right-triangle';
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('adaptive layout', () => {
  test.use({ appOptions: { setup: withAttempts() } });

  test('wide screens get a resizable two-pane split that Ctrl+B collapses; no horizontal overflow', async ({ page, goto }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await goto(PROBLEM);
    await expect(page.getByRole('heading', { name: 'Right triangle of stars', level: 1 })).toBeVisible();
    await expect(page.getByRole('tablist')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Statement', level: 2 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your Attempt', level: 2 })).toBeVisible();
    expect(await noOverflow(page)).toBe(true);

    // Resize with the keyboard (the separator is also draggable).
    const separator = page.getByRole('separator', { name: 'Resize panes' });
    const before = Number(await separator.getAttribute('aria-valuenow'));
    await separator.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(Number(await separator.getAttribute('aria-valuenow'))).toBe(before + 4);
    const box = await separator.boundingBox();
    await page.mouse.move(box.x + 2, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x - 150, box.y + 200, { steps: 5 });
    await page.mouse.up();
    expect(Number(await separator.getAttribute('aria-valuenow'))).toBeLessThan(before);

    // Ctrl+B toggles the statement pane.
    await page.keyboard.press('Control+b');
    await expect(page.getByRole('heading', { name: 'Statement', level: 2 })).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Your Attempt' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show statement pane' })).toBeVisible();
    await page.keyboard.press('Control+b');
    await expect(page.getByRole('heading', { name: 'Statement', level: 2 })).toBeVisible();
  });

  test('tiled windows get sticky segmented tabs and a pinned goal strip without horizontal overflow', async ({ page, goto }) => {
    await page.setViewportSize({ width: 800, height: 700 });
    await goto(PROBLEM);
    const tabs = page.getByRole('tablist', { name: 'Workspace sections' });
    await expect(tabs.getByRole('tab')).toHaveText(['Statement', 'Attempt', 'Tools', 'Solution & History']);
    await expect(page.getByRole('separator')).toHaveCount(0);
    await expect(page.getByLabel('Goal progress')).toBeVisible();
    expect(await noOverflow(page)).toBe(true);

    // One section at a time.
    await expect(page.getByRole('heading', { name: 'Statement', level: 2 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your Attempt' })).toBeHidden();
    await tabs.getByRole('tab', { name: 'Attempt' }).click();
    await expect(page.getByRole('heading', { name: 'Your Attempt' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Attempt' })).toBeVisible();
    await tabs.getByRole('tab', { name: 'Tools' }).click();
    await expect(page.getByLabel('C++ code')).toBeVisible();
    await tabs.getByRole('tab', { name: 'Solution & History' }).click();
    await expect(page.getByRole('heading', { name: 'Reference Solution' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Past Attempts' })).toBeVisible();
    expect(await noOverflow(page)).toBe(true);

    // Sticky: after scrolling the long statement the tabs are still on screen.
    await tabs.getByRole('tab', { name: 'Statement' }).click();
    await page.mouse.wheel(0, 1200);
    await expect(tabs).toBeInViewport();
    await expect(page.getByLabel('Goal progress')).toBeInViewport();
    expect(await noOverflow(page)).toBe(true);

    // Crossing the breakpoint switches layout live.
    await page.setViewportSize({ width: 1200, height: 700 });
    await expect(page.getByRole('separator', { name: 'Resize panes' })).toBeVisible();
    await expect(page.getByRole('tablist')).toHaveCount(0);
  });

  test('breadcrumb keeps Today > Track > Problem with a link back to the Topic on the Track', async ({ page, goto }) => {
    await goto(PROBLEM);
    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(crumbs).toContainText('Today');
    await expect(crumbs).toContainText('DSA');
    await expect(crumbs).toContainText('Right triangle of stars');
    await crumbs.getByRole('link', { name: 'DSA' }).click();
    await expect(page).toHaveURL(/\/tracks\/dsa#topic-loops$/);
  });
});

test.describe('Smart Editorial Renderer', () => {
  test.use({ appOptions: { setup: withAttempts() } });

  test('formats headings, examples, callouts, steps and commands and escapes literal HTML', async ({ page, context, goto }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 1280, height: 800 });
    await goto(PROBLEM);
    const statement = page.getByRole('region', { name: 'Statement and reference' });
    await expect(statement.getByRole('heading', { name: 'Example', level: 3 })).toBeVisible();
    await expect(statement.getByRole('heading', { name: 'Tasks', level: 3 })).toBeVisible();
    await expect(statement.getByRole('note', { name: 'Checkpoint' })).toContainText('predict the output for n=2');
    await expect(statement.getByRole('listitem').filter({ hasText: 'Trace n=3.' })).toBeVisible();
    await expect(statement.getByRole('figure', { name: 'Terminal' })).toContainText('git status --short');
    await expect(statement.getByRole('figure', { name: 'Output example' })).toContainText('***');

    // Literal HTML is text, never markup.
    await expect(statement).toContainText('<script>window.__pwned = 1</script>');
    await expect(statement).toContainText('onerror="window.__pwned = 2"');
    expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
    expect(await page.locator('#main script, #main img').count()).toBe(0);

    // One-click copy.
    await statement.getByRole('button', { name: 'Copy Input example' }).click();
    await expect(statement.getByRole('button', { name: 'Copy Input example' })).toContainText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('3');
    await statement.getByRole('button', { name: 'Copy Terminal' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('git status --short');

    // Input example -> custom runner input.
    await statement.getByRole('button', { name: 'Use Input example in the runner' }).click();
    await expect(page.getByLabel('Custom input')).toHaveValue('3\n');
  });
});

test.describe('Attempt Notebook autosave', () => {
  test.use({ appOptions: { setup: withAttempts((root) => put(root, attemptFile(root, 'a1').replace(`${root}/`, ''), attempt('a1'))) } });

  test('First Idea and Working approach save after 500ms with live status and land on disk', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    const status = page.getByRole('status').filter({ hasText: /Saved|Saving|Not saved/ });
    await expect(status).toHaveText('Saved');
    await page.getByLabel('First Idea').fill('Nested loops, one per row');
    await expect(status).toHaveText('Saving…');
    await expect(status).toHaveText('Saved');
    expect((await readAttempt(app.root, 'a1')).firstIdea).toBe('Nested loops, one per row');
    await page.getByLabel('Working approach').fill('Outer i, inner j <= i');
    await expect(status).toHaveText('Saved');
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).workingApproach).toBe('Outer i, inner j <= i');
  });

  test('typing is flushed immediately when the route changes', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    await page.getByLabel('First Idea').fill('typed just before leaving');
    await page.getByRole('link', { name: 'Learn Deep, go to Today' }).click(); // well inside the 500ms window
    await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).firstIdea).toBe('typed just before leaving');
  });

  test('typing is flushed when the tab is hidden', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    await page.getByLabel('First Idea').fill('flush on hide');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).firstIdea).toBe('flush on hide');
  });

  test('saves are serialized: never two PATCH requests in flight, and the last text wins', async ({ page, app, goto }) => {
    let active = 0;
    let max = 0;
    const bodies = [];
    await page.route('**/api/problems/right-triangle/attempts/a1', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      active++; max = Math.max(max, active);
      bodies.push(route.request().postDataJSON());
      await new Promise((r) => setTimeout(r, 300));
      active--;
      return route.continue();
    });
    await goto(PROBLEM);
    const idea = page.getByLabel('First Idea');
    await idea.fill('one');
    await page.waitForTimeout(600); // first request now in flight (slow)
    await idea.fill('two');
    await page.waitForTimeout(600);
    await idea.fill('three');
    await expect(page.getByRole('status').filter({ hasText: /Saved/ })).toBeVisible({ timeout: 5000 });
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).firstIdea).toBe('three');
    expect(max).toBe(1);
    expect(bodies.at(-1).firstIdea).toBe('three');
  });

  test('a failed save shows the error and Retry saves the kept text', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    let fail = true;
    await page.route('**/api/problems/right-triangle/attempts/a1', (route) => (
      fail && route.request().method() === 'PATCH' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"disk full"}' }) : route.continue()));
    await page.getByLabel('First Idea').fill('do not lose me');
    await expect(page.getByText('Not saved: disk full')).toBeVisible();
    fail = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    expect((await readAttempt(app.root, 'a1')).firstIdea).toBe('do not lose me');
  });
});

test.describe('Wrong Paths and Alternative Solutions', () => {
  test.use({
    appOptions: {
      setup: withAttempts((root) => put(root, 'data/attempts/right-triangle/a1.json', attempt('a1', {
        firstIdea: 'loops', wrongPaths: [evidenceWp, { description: 'Recursion first', whyItFails: 'Too deep' }], alternativeSolutions: [{ description: 'Recursion' }, { description: 'Maths formula' }],
      }))),
    },
  });

  test('inline edit keeps runner evidence; delete asks for confirmation', async ({ page, app, goto }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto(PROBLEM);
    const list = page.getByRole('list', { name: 'Wrong Paths', exact: true });
    const first = list.getByRole('listitem', { name: 'Wrong Path 1' });
    await expect(first.getByRole('group', { name: 'Runner evidence' })).toContainText('return 0;');

    await first.getByRole('button', { name: 'Edit Wrong Path 1' }).click();
    // Evidence is not editable: only the two text fields are offered.
    await expect(first.getByRole('textbox')).toHaveCount(2);
    await first.getByLabel('The approach that fails').fill('Print n stars on every row');
    await first.getByLabel('Why it fails', { exact: true }).fill('Every row has n stars, but row i needs i');
    await first.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(first).toContainText('Print n stars on every row');
    await expect(first.getByRole('group', { name: 'Runner evidence' })).toContainText('return 0;');
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).wrongPaths[0].description).toBe('Print n stars on every row');
    const saved = (await readAttempt(app.root, 'a1')).wrongPaths[0];
    expect(saved).toEqual({ ...evidenceWp, description: 'Print n stars on every row', whyItFails: 'Every row has n stars, but row i needs i' });

    // Cancel keeps it; confirm removes only that one.
    await list.getByRole('button', { name: 'Delete Wrong Path 2' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Delete Wrong Path 2?' })).toBeVisible();
    await page.getByRole('button', { name: 'Keep it' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await list.getByRole('button', { name: 'Delete Wrong Path 2' }).click();
    await page.getByRole('button', { name: 'Yes, delete' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).wrongPaths.length).toBe(1);
    expect((await readAttempt(app.root, 'a1')).wrongPaths[0].failingCase).toEqual(failingCase);
  });

  test('a new Wrong Path needs a "why", is amber discovery content and persists', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    const form = page.getByRole('form', { name: 'Add a Wrong Path' });
    const add = form.getByRole('button', { name: 'Add Wrong Path' });
    await expect(add).toBeDisabled();
    await form.getByLabel('The approach that fails').fill('Use a formula');
    await expect(add).toBeDisabled();
    await form.getByLabel('Why it fails (required)').fill('There is no closed form');
    await add.click();
    const list = page.getByRole('list', { name: 'Wrong Paths', exact: true });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).wrongPaths.at(-1)).toEqual({ description: 'Use a formula', whyItFails: 'There is no closed form' });
  });

  test('Alternative Solutions can be added, edited and deleted with confirmation', async ({ page, app, goto }) => {
    await goto(PROBLEM);
    const list = page.getByRole('list', { name: 'Alternative Solutions', exact: true });
    await list.getByRole('button', { name: 'Edit Alternative Solution 1' }).click();
    await list.getByRole('textbox', { name: 'Alternative Solution 1' }).fill('Recursion with memo');
    await list.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(list).toContainText('Recursion with memo');
    await list.getByRole('button', { name: 'Delete Alternative Solution 2' }).click();
    await page.getByRole('button', { name: 'Yes, delete' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await page.getByRole('form', { name: 'Add an Alternative Solution' }).getByRole('textbox').fill('Bit tricks');
    await page.getByRole('button', { name: 'Add Alternative Solution' }).click();
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).alternativeSolutions.map((s) => s.description)).toEqual(['Recursion with memo', 'Bit tricks']);
  });
});

test.describe('closed Attempts, Tutor Notes and Past Attempts', () => {
  test.use({
    appOptions: {
      setup: withAttempts((root) => put(root, 'data/attempts/right-triangle/old.json', attempt('old', {
        status: 'closed', closedAt: '2026-12-05T10:30:00.000Z', firstIdea: 'Square it', wrongPaths: [evidenceWp], workingApproach: 'Triangle loops',
        alternativeSolutions: [{ description: 'Recursion' }], tutorNotes: 'Why does it fail for n = 1?',
      }))),
    },
  });

  test('Tutor Notes show inline, and a follow-up expands why or appends a Wrong Path without touching the rest', async ({ page, app, goto }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto(PROBLEM);
    const past = page.locator('details').filter({ hasText: 'Tutor Notes' });
    await expect(past).toHaveAttribute('open', '');
    await expect(past.getByRole('note', { name: 'Tutor Notes' })).toContainText('Why does it fail for n = 1?');
    await expect(past.getByRole('note', { name: 'Tutor Notes' })).toContainText('Follow-up pending');

    // Closed Attempts cannot be deleted from, nor can descriptions change.
    await expect(past.getByRole('button', { name: /Delete/ })).toHaveCount(0);
    await past.getByRole('button', { name: 'Expand why Wrong Path 1 fails' }).click();
    const card = past.getByRole('listitem', { name: 'Wrong Path 1' });
    await expect(card.getByRole('textbox')).toHaveCount(1); // only "why" can grow; the description is fixed
    await card.getByLabel('Why it fails', { exact: true }).fill('Rows must grow; for n = 1 it prints one star by luck');
    await card.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(async () => (await readAttempt(app.root, 'old')).wrongPaths[0].whyItFails).toBe('Rows must grow; for n = 1 it prints one star by luck');

    const form = past.getByRole('form', { name: /follow-up Wrong Path/ });
    await form.getByLabel('The approach that fails').fill('Count stars with a formula');
    await form.getByLabel('Why it fails (required)').fill('n=1 hides the bug');
    await form.getByRole('button', { name: 'Add follow-up Wrong Path' }).click();
    await expect.poll(async () => (await readAttempt(app.root, 'old')).wrongPaths.length).toBe(2);
    const stored = await readAttempt(app.root, 'old');
    expect(stored.wrongPaths[0]).toEqual({ ...evidenceWp, whyItFails: 'Rows must grow; for n = 1 it prints one star by luck' });
    expect(stored).toMatchObject({ status: 'closed', firstIdea: 'Square it', workingApproach: 'Triangle loops', tutorNotes: 'Why does it fail for n = 1?' });
    expect(stored.wrongPaths[1].description).toBe('Count stars with a formula');
  });

  test('with no open Attempt the learner can start a new one', async ({ page, goto }) => {
    await goto(PROBLEM);
    await page.getByRole('button', { name: 'Start Attempt' }).click();
    await expect(page.getByLabel('First Idea')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finish Attempt' })).toBeVisible();
  });
});

test.describe('Reference Solution gate', () => {
  test.use({ appOptions: { setup: withAttempts((root) => put(root, 'data/attempts/right-triangle/a1.json', attempt('a1'))) } });

  test('a visual checklist updates as the First Idea and a Wrong Path are written, then reveals the formatted solution', async ({ page, app, goto }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto(PROBLEM);
    const checklist = page.getByRole('list', { name: 'Unlock checklist' });
    const reveal = page.getByRole('button', { name: 'Show Reference Solution' });
    const item = (label) => checklist.getByRole('listitem').filter({ hasText: label });
    await expect(item('A First Idea')).toContainText('(still needed)');
    await expect(item('At least one Wrong Path')).toContainText('(still needed)');
    await expect(reveal).toBeDisabled();
    expect((await app.get('/api/problems/right-triangle/solution')).status).toBe(403);

    await page.getByLabel('First Idea').fill('Nested loops');
    await expect(item('A First Idea')).toContainText('(done)');
    await expect(reveal).toBeDisabled();

    const form = page.getByRole('form', { name: 'Add a Wrong Path' });
    await form.getByLabel('The approach that fails').fill('One loop');
    await form.getByLabel('Why it fails (required)').fill('Cannot make rows');
    await form.getByRole('button', { name: 'Add Wrong Path' }).click();
    await expect(item('At least one Wrong Path')).toContainText('(done)');
    await expect(reveal).toBeEnabled();
    await reveal.click();
    const text = page.getByRole('region', { name: 'Reference Solution text' });
    await expect(text.getByRole('figure', { name: 'C++' })).toContainText('the answer');
    await expect(text.getByRole('note', { name: 'Alternative Solution' })).toHaveCount(0); // inside the code block, not a callout
    await expect(reveal).toHaveCount(0);
  });
});

test.describe('Light Session Wrong-Path Mode', () => {
  test.use({
    appOptions: {
      setup: withAttempts((root) => put(root, 'data/attempts/right-triangle/old.json', attempt('old', {
        status: 'closed', firstIdea: 'Square it', wrongPaths: [{ description: 'Square', whyItFails: 'Rows must grow' }],
      }))),
    },
  });

  test('&lightAttempt= shows a focused form that appends one Wrong Path to the earlier Attempt', async ({ page, app, goto }) => {
    await goto(`${PROBLEM}&lightAttempt=old`);
    await expect(page.getByRole('heading', { name: 'Light Session: one Wrong Path' })).toBeVisible();
    await expect(page.getByLabel('Your Attempt')).toHaveCount(0);
    await expect(page.getByText('First Idea: Square it')).toBeVisible();
    await page.getByLabel('The approach that fails').fill('Hard-code n = 3');
    await page.getByLabel('Why it fails (required)').fill('Breaks for any other n');
    await page.getByRole('button', { name: 'Save Wrong Path' }).click();
    await expect(page.getByText('Wrong Path saved. Your Light Session is enough for today.')).toBeVisible();
    const stored = await readAttempt(app.root, 'old');
    expect(stored.wrongPaths).toEqual([
      { description: 'Square', whyItFails: 'Rows must grow' },
      { description: 'Hard-code n = 3', whyItFails: 'Breaks for any other n' },
    ]);
    expect(stored.status).toBe('closed');
  });

  test('a Light Session started on Today lands here', async ({ page, goto }) => {
    await goto('/');
    await page.getByRole('button', { name: 'Start Light Session' }).click();
    await expect(page.getByRole('heading', { name: 'Light Session: one Wrong Path' })).toBeVisible();
    await expect(page).toHaveURL(/lightAttempt=old/);
  });

  test('an unknown lightAttempt says so', async ({ page, goto }) => {
    await goto(`${PROBLEM}&lightAttempt=nope`);
    await expect(page.getByRole('alert')).toContainText('no longer exists');
  });
});

test.describe('kind-specific tools and labels', () => {
  test.use({ appOptions: { setup: withAttempts() } });

  test('project, drill and math Problems use their own Wrong Path labels and tools', async ({ page, goto }) => {
    await goto('/problem?id=project-one');
    await page.getByRole('button', { name: 'Start Attempt' }).click();
    await expect(page.getByLabel('What I assumed')).toBeVisible();
    await expect(page.getByLabel('Why it broke (required)')).toBeVisible();
    await page.getByRole('tab', { name: 'Tools' }).or(page.getByLabel('Public GitHub repo')).first().waitFor();
    await expect(page.getByLabel('Public GitHub repo')).toBeVisible();

    await goto('/problem?id=drill-one');
    await page.getByRole('button', { name: 'Start Attempt' }).click();
    await expect(page.getByLabel('Command I ran')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create fresh practice folder' })).toBeVisible();

    await goto('/problem?id=math-one');
    await page.getByRole('button', { name: 'Start Attempt' }).click();
    await expect(page.getByLabel('The wrong step')).toBeVisible();
    await expect(page.getByLabel('Photos of paper work')).toBeAttached();
  });
});

test.describe('runner capture', () => {
  test.use({ appOptions: { setup: withAttempts((root) => put(root, 'data/attempts/right-triangle/a1.json', attempt('a1', { firstIdea: 'loops' }))) } });

  test('Capture as Wrong Path copies the failing run into the notebook as read-only evidence', async ({ page, app, goto }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto(PROBLEM);
    await setCode(page, '#include <iostream>\nint main() { std::cout << "x\\n"; }\n');
    await page.getByRole('button', { name: 'Run test cases' }).click();
    await expect(page.getByRole('heading', { name: 'Wrong answer' })).toBeVisible({ timeout: 30000 });
    await page.getByRole('button', { name: 'Capture as Wrong Path' }).first().click();
    const form = page.getByRole('form', { name: 'Add a Wrong Path' });
    await expect(form.getByLabel('The approach that fails')).toHaveValue('Failing run: wrong');
    await expect(form.getByLabel('Why it fails (required)')).toBeFocused();
    await expect(form.getByRole('group', { name: 'Runner evidence' })).toContainText('Failing case: wrong');
    await form.getByLabel('Why it fails (required)').fill('Prints a single star');
    await form.getByRole('button', { name: 'Add Wrong Path' }).click();
    await expect.poll(async () => (await readAttempt(app.root, 'a1')).wrongPaths.length).toBe(1);
    const saved = (await readAttempt(app.root, 'a1')).wrongPaths[0];
    expect(saved.failingCase.verdict).toBe('wrong');
    expect(saved.code).toContain('std::cout');
    expect((await readAttempt(app.root, 'a1')).runs.length).toBe(1);
  });
});

test.describe('Fresh Problem: sealed mode, permanent close, Topic Wrong Path Vault', () => {
  test.use({
    appOptions: {
      setup: withAttempts(async (root) => {
        await put(root, 'content/dsa/loops/topic.json', {
          title: 'Loop pattern printing', order: 1, requires: [],
          breadth: [{ problem: 'right-triangle', shape: 'triangle' }], depth: [{ id: 'q1', question: 'Why?' }],
        });
        await put(root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['right-triangle'], depthPassed: ['q1'] } } });
        await put(root, 'content/dsa/loops/problems/fresh-one.json', { title: 'Fresh stars', kind: 'code', statement: 'Fresh.', fresh: true });
        await put(root, 'data/attempts/right-triangle/old.json', attempt('old', { status: 'closed', wrongPaths: [{ description: 'Old idea', whyItFails: 'Old reason' }] }));
      }),
    },
  });

  const openFresh = async (page, goto) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto('/problem?id=fresh-one');
    await expect(page.getByRole('heading', { name: 'Fresh stars', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Start Attempt' }).click();
  };

  test('an open Fresh Attempt is sealed and offers only a deliberate permanent close', async ({ page, goto }) => {
    await openFresh(page, goto);
    await expect(page.getByText('Fresh Problem · Topic History Sealed')).toBeVisible();
    await expect(page.getByText(/stay locked until this Fresh Attempt is closed/)).toBeVisible();
    await expect(page.getByText('Old reason')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Finish Attempt' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Topic Wrong Path Vault' })).toHaveCount(0);
    // Past Attempts do not leak Topic history either.
    await expect(page.getByText('History for this Topic is sealed until the Fresh Attempt closes.')).toBeVisible();
    await expect(page.getByText('Old idea')).toHaveCount(0);
    // Choosing only opens a confirmation; "Go back" leaves the Attempt open.
    await page.getByRole('button', { name: 'Passed', exact: true }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('This cannot be undone');
    await dialog.getByRole('button', { name: 'Go back' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Passed', exact: true })).toBeVisible();
  });

  test('closing as Passed is permanent, unlocks the Vault and never offers a new Attempt', async ({ page, app, goto }) => {
    await openFresh(page, goto);
    await page.getByRole('button', { name: 'Passed', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Close as Passed' }).click();
    const outcome = page.getByRole('region', { name: 'Fresh Problem outcome' });
    await expect(outcome).toContainText('Outcome: passed');
    const vault = page.getByRole('region', { name: 'Topic Wrong Path Vault' });
    await expect(vault.getByText('Old idea')).toBeVisible();
    await expect(vault.getByText('Why it fails: Old reason')).toBeVisible();
    await expect(page.getByText('Fresh Problem · Closed')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Attempt' })).toHaveCount(0);
    await expect(page.getByRole('form', { name: /follow-up Wrong Path/ })).toHaveCount(0);
    const progress = await app.getJson('/api/progress');
    expect(JSON.stringify(progress)).not.toContain('"skillGap":true');
    // Revisiting shows the same read-only outcome and Vault.
    await page.reload();
    await expect(page.getByRole('region', { name: 'Fresh Problem outcome' })).toContainText('Outcome: passed');
    await expect(page.getByRole('region', { name: 'Topic Wrong Path Vault' }).getByText('Old idea')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Attempt' })).toHaveCount(0);
    await expect(page.getByText('This Fresh Problem has already been attempted.')).toBeVisible();
  });

  test('closing as Failed flags a Skill Gap on the Topic', async ({ page, app, goto }) => {
    await openFresh(page, goto);
    await page.getByRole('button', { name: 'Failed → Flag Skill Gap' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /Close as Failed/ }).click();
    await expect(page.getByRole('region', { name: 'Fresh Problem outcome' })).toContainText('Outcome: failed');
    await expect(page.getByRole('region', { name: 'Topic Wrong Path Vault' }).getByText('Old idea')).toBeVisible();
    const flagged = JSON.parse(await readFile(join(app.root, 'data/progress/dsa.json'), 'utf8'));
    expect(flagged.topics.loops.skillGap).toBe(true);
    await goto('/tracks/dsa');
    await expect(page.getByRole('region', { name: 'Loop pattern printing, Skill Gap' })).toBeVisible();
  });
});

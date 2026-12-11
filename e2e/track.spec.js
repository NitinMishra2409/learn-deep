import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect, SPA_BASE } from './support/fixtures.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), JSON.stringify(data));
};
const attempt = (id, extra = {}) => ({
  id, problemId: 'right-triangle', status: 'closed', createdAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:00:00.000Z',
  firstIdea: '', wrongPaths: [], workingApproach: '', alternativeSolutions: [], ...extra,
});
const wp = { description: 'Fixed bound', whyItFails: 'Rows differ' };
const problem = (title, extra = {}) => ({ title, kind: 'code', statement: 'x', ...extra });

// DSA: Loops (current, two Breadth shapes, two Depth questions) then Arrays (locked behind
// Loops AND the Maths Topic Number theory). Fixture Arrays already requires Number theory.
const roadmap = async (root) => {
  await put(root, 'content/dsa/loops/topic.json', {
    title: 'Loop pattern printing', order: 1, requires: [],
    breadth: [{ problem: 'right-triangle', shape: 'triangle' }, { problem: 'diamond', shape: 'symmetric' }],
    depth: [{ id: 'why-nested', question: 'Why does the inner bound depend on i?' }, { id: 'zero', question: 'What happens at n = 0?' }],
  });
  await put(root, 'content/dsa/loops/problems/diamond.json', problem('Diamond', { kind: 'drill', batch: '2026-W50' }));
  await put(root, 'content/dsa/arrays/problems/array-task.json', problem('Reverse an array'));
  await put(root, 'content/maths/number-theory/problems/gcd.json', problem('Greatest common divisor', { kind: 'math' }));
  await put(root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['right-triangle'], depthPassed: ['zero'] } } });
  await put(root, 'data/attempts/right-triangle/a1.json', attempt('a1', { wrongPaths: [wp, wp], tutorNotes: 'Check n = 1' }));
  await put(root, 'data/attempts/right-triangle/a2.json', attempt('a2', { status: 'open' }));
};

test.describe('Track roadmap', () => {
  test.use({ appOptions: { setup: roadmap } });

  test('a Track card opens its roadmap with ordered Topics, statuses and filters', async ({ page, app, goto }) => {
    await goto('/');
    await page.getByRole('link', { name: 'DSA', exact: true }).click();
    await expect(page).toHaveURL(`${app.url}${SPA_BASE}/tracks/dsa`);
    await expect(page.getByRole('heading', { name: 'DSA', level: 1 })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('DSA');

    const topics = page.getByRole('list', { name: 'Topics' }).getByRole('heading', { level: 2 });
    await expect(topics).toHaveText(['Loop pattern printing', 'Arrays']);
    await expect(page.getByRole('region', { name: 'Loop pattern printing, Current' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Arrays, Locked' })).toBeVisible();

    // Current auto-expands; Locked does not.
    await expect(page.getByRole('button', { name: 'Loop pattern printing' })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('button', { name: 'Arrays' })).toHaveAttribute('aria-expanded', 'false');

    await page.getByRole('button', { name: 'Current & Skill Gaps' }).click();
    await expect(topics).toHaveText(['Loop pattern printing']);
    await page.getByRole('button', { name: 'Mastered', exact: true }).click();
    await expect(page.getByText('No Topics match this filter.')).toBeVisible();
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(topics).toHaveCount(2);
  });

  test('an unlocked Topic shows Check progress and Problem rows with badges, and rows open the Problem', async ({ page, app, goto }) => {
    await goto('/tracks/dsa');
    const shapes = page.getByRole('list', { name: 'Breadth Check shapes' });
    await expect(shapes.getByRole('listitem', { name: /triangle.*passed/ })).toBeVisible();
    await expect(shapes.getByRole('listitem', { name: /symmetric.*pending/ })).toBeVisible();
    await expect(page.getByText('Depth Check · 1 of 2 passed')).toBeVisible();
    const questions = page.getByRole('list', { name: 'Depth Check questions' });
    await expect(questions.getByRole('listitem', { name: /Why does the inner bound depend on i\?.*pending/ })).toBeVisible();
    await expect(questions.getByRole('listitem', { name: /n = 0.*passed/ })).toBeVisible();

    const triangle = page.getByRole('link', { name: /Right triangle of stars/ });
    await expect(triangle).toContainText('code');
    await expect(triangle).toContainText('2 Attempts');
    await expect(triangle).toContainText('2 Wrong Paths');
    await expect(triangle).toContainText('Open Attempt');
    await expect(triangle).toContainText('Tutor Notes');
    const diamond = page.getByRole('link', { name: /Diamond/ });
    await expect(diamond).toContainText('drill');
    await expect(diamond).toContainText('Batch 2026-W50');
    await expect(diamond).not.toContainText('Attempt');

    await triangle.click();
    await expect(page).toHaveURL(`${app.url}${SPA_BASE}/problem?id=right-triangle`);
  });

  test('Locked Topics keep Problems as non-clickable rows and prerequisite pills jump to the blocking Topic', async ({ page, app, goto }) => {
    await goto('/tracks/dsa');
    await page.getByRole('button', { name: 'Arrays' }).click();
    const row = page.getByRole('region', { name: 'Arrays, Locked' }).getByRole('list', { name: 'Problems' }).getByRole('listitem');
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('link', { name: /Reverse an array/ })).toHaveCount(0);
    // The server refuses the Problem too, so there is no dead link to follow.
    expect((await app.get('/api/problems/array-task')).status).toBe(403);

    // Same-Track prerequisite scrolls to and opens Loops.
    await page.getByRole('button', { name: 'Loop pattern printing' }).click(); // collapse it first
    await page.getByRole('link', { name: 'Master Loop pattern printing first' }).click();
    await expect(page).toHaveURL(/#topic-loops$/);
    await expect(page.getByRole('button', { name: 'Loop pattern printing' })).toHaveAttribute('aria-expanded', 'true');

    // Cross-Track prerequisite navigates to the Maths Track and opens Number theory.
    await page.getByRole('link', { name: 'Master Number theory (Maths) first' }).click();
    await expect(page).toHaveURL(`${app.url}${SPA_BASE}/tracks/maths#topic-number-theory`);
    await expect(page.getByRole('heading', { name: 'Maths', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Number theory' })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: /Greatest common divisor/ })).toBeVisible();
  });

  test('a direct link with a Topic hash opens that Topic', async ({ page, goto }) => {
    await goto('/tracks/dsa#topic-arrays');
    await expect(page.getByRole('button', { name: 'Arrays' })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('region', { name: 'Arrays, Locked' }).getByRole('listitem').filter({ hasText: 'Reverse an array' })).toHaveAttribute('aria-disabled', 'true');
  });
});

test.describe('Mastered and Skill Gap Topics', () => {
  test.use({ appOptions: { setup: async (root) => {
    await roadmap(root);
    await put(root, 'content/dsa/loops/problems/fresh-a.json', problem('Fresh stars', { fresh: true }));
    await put(root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['right-triangle', 'diamond'], depthPassed: ['why-nested', 'zero'] } } });
    await put(root, 'content/maths/number-theory/topic.json', {
      title: 'Number theory', order: 1, requires: [],
      breadth: [{ problem: 'gcd', shape: 'euclid' }], depth: [{ id: 'why-gcd', question: 'Why does Euclid terminate?' }],
    });
    await put(root, 'data/progress/maths.json', { topics: { 'number-theory': { breadthPassed: ['gcd'], depthPassed: ['why-gcd'], skillGap: true } } });
  } } });

  test('Mastered Topics collapse with a Check summary and Fresh Problem indicator, and expand on click', async ({ page, goto }) => {
    await goto('/tracks/dsa');
    const loops = page.getByRole('region', { name: 'Loop pattern printing, Mastered' });
    await expect(loops).toContainText('Breadth Check 2/2');
    await expect(loops).toContainText('Depth Check 2/2');
    await expect(loops).toContainText('Fresh Problem available');
    const toggle = page.getByRole('button', { name: 'Loop pattern printing' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(page.getByRole('link', { name: /Fresh stars/ })).toContainText('Fresh');
    // Arrays is blocked only by Number theory, a Skill Gap that still counts as Mastered.
    await expect(page.getByRole('region', { name: 'Arrays, Current' })).toBeVisible();
    await page.getByRole('button', { name: 'Mastered', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Topics' }).getByRole('heading', { level: 2 })).toHaveText(['Loop pattern printing']);
  });

  test('a Skill Gap Topic auto-expands', async ({ page, goto }) => {
    await goto('/tracks/maths');
    await expect(page.getByRole('region', { name: 'Number theory, Skill Gap' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Number theory' })).toHaveAttribute('aria-expanded', 'true');
  });
});

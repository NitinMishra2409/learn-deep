import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test, expect, SPA_BASE } from './support/fixtures.js';

const put = async (root, file, data) => {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), JSON.stringify(data));
};
const attempt = (id, extra = {}) => ({
  id, problemId: 'right-triangle', status: 'open', createdAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:00:00.000Z',
  firstIdea: '', wrongPaths: [], workingApproach: '', alternativeSolutions: [], ...extra,
});
const topBar = (page) => page.getByRole('banner');
const timer = (page) => page.getByRole('timer', { name: 'Session timer' });

// Four Tracks (DSA 4, Web Dev 2, Dev Tools 1, Maths 0) and a Maths Problem.
const fourTracks = async (root) => {
  await put(root, 'content/web-dev/track.json', { title: 'Web Dev', weight: 2 });
  await put(root, 'content/dev-tools/track.json', { title: 'Dev Tools', weight: 1 });
  await put(root, 'content/maths/number-theory/problems/gcd.json', { title: 'Greatest common divisor', kind: 'math', statement: 'Find gcd(12, 18).' });
};

test.describe('Up Next hero', () => {
  test.use({ appOptions: { setup: fourTracks } });

  test('starts a 25-minute Session on the weight-suggested Track and opens its next unattempted Problem', async ({ page, app, goto }) => {
    await goto('/');
    await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Right triangle of stars' })).toBeVisible();
    await expect(page.getByLabel('Study focus')).toHaveValue('dsa');

    await page.getByRole('button', { name: 'Begin DSA Session' }).click();
    await expect(timer(page)).toBeVisible();
    await expect(page).toHaveURL(`${app.url}${SPA_BASE}/problem?id=right-triangle`);
    expect((await app.getJson('/api/today')).activeSession).toMatchObject({ track: 'dsa', kind: 'full' });
  });

  test('the learner can switch Track before starting', async ({ page, app, goto }) => {
    await goto('/');
    await page.getByLabel('Study focus').selectOption('maths');
    await expect(page.getByRole('heading', { name: 'Greatest common divisor' })).toBeVisible();
    await page.getByRole('button', { name: 'Begin Maths Session' }).click();
    await expect(page).toHaveURL(`${app.url}${SPA_BASE}/problem?id=gcd`);
    expect((await app.getJson('/api/today')).activeSession.track).toBe('maths');
  });

  test('with a Session already running the hero only opens the Problem, never a second Session', async ({ page, app, goto }) => {
    await app.post('/api/sessions', { track: 'dsa', kind: 'full' });
    await goto('/');
    await expect(page.getByRole('button', { name: /^Begin / })).toHaveCount(0);
    await page.getByRole('link', { name: /Continue: Right triangle of stars/ }).click();
    await expect(page).toHaveURL(`${app.url}${SPA_BASE}/problem?id=right-triangle`);
  });
});

test.describe('open Attempt', () => {
  test.use({ appOptions: { setup: async (root) => {
    await fourTracks(root);
    await put(root, 'data/attempts/right-triangle/a1.json', attempt('a1'));
    // Even a Skill Gap on the suggested Track does not outrank resuming.
    await put(root, 'data/progress/dsa.json', { topics: { loops: { skillGap: true } } });
  } } });

  test('resuming the open Attempt takes priority', async ({ page, app, goto }) => {
    await goto('/');
    await expect(page.getByRole('heading', { name: 'Resume: Right triangle of stars' })).toBeVisible();
    await page.getByRole('link', { name: 'Resume Attempt' }).click();
    await expect(page).toHaveURL(`${app.url}${SPA_BASE}/problem?id=right-triangle`);
    // No Session was started by resuming.
    expect((await app.getJson('/api/today')).activeSession).toBeNull();
  });

  test('picking another Track overrides the resume suggestion', async ({ page, goto }) => {
    await goto('/');
    await page.getByLabel('Study focus').selectOption('maths');
    await expect(page.getByRole('heading', { name: 'Greatest common divisor' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Resume Attempt' })).toHaveCount(0);
  });
});

const topicWithChecks = {
  title: 'Loop pattern printing', order: 1, requires: [],
  breadth: [{ problem: 'right-triangle', shape: 'triangle' }, { problem: 'gcd', shape: 'other' }],
  depth: [{ id: 'why', question: 'Why a nested loop?' }, { id: 'edge', question: 'What if n is 0?' }],
};

test.describe('Skill Gap repair and attention strip', () => {
  test.use({ appOptions: { setup: async (root) => {
    await fourTracks(root);
    await put(root, 'content/dsa/loops/topic.json', { ...topicWithChecks, breadth: [{ problem: 'right-triangle', shape: 'triangle' }], depth: [{ id: 'why', question: 'Why?' }] });
    await put(root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['right-triangle'], depthPassed: ['why'], skillGap: true } } });
    await put(root, 'data/attempts/right-triangle/old.json', attempt('old', { status: 'closed', tutorNotes: 'Why does n=1 work?' }));
  } } });

  test('a Skill Gap on the Track comes next and the strip lists the gap and unread Tutor Notes', async ({ page, goto }) => {
    await goto('/');
    await expect(page.getByRole('heading', { name: 'Repair: Loop pattern printing' })).toBeVisible();
    const strip = page.getByRole('region', { name: 'Needs attention' });
    await expect(strip.getByRole('region', { name: 'Skill Gaps' })).toContainText('Loop pattern printing');
    await expect(strip.getByRole('region', { name: 'Tutor Notes' }).getByRole('link', { name: /Right triangle of stars/ })).toBeVisible();
    await expect(strip.getByRole('region', { name: 'Fresh Problems' })).toHaveCount(0);
  });
});

test.describe('available Fresh Problems', () => {
  test.use({ appOptions: { setup: async (root) => {
    await put(root, 'content/dsa/loops/topic.json', { ...topicWithChecks, breadth: [{ problem: 'right-triangle', shape: 'triangle' }], depth: [{ id: 'why', question: 'Why?' }] });
    await put(root, 'content/dsa/loops/problems/fresh-a.json', { title: 'Fresh diamond', kind: 'code', statement: 'New shape.', fresh: true });
    await put(root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['right-triangle'], depthPassed: ['why'] } } });
  } } });

  test('a Fresh Problem on a Mastered Topic is offered; the Hero never starts it', async ({ page, app, goto }) => {
    await goto('/');
    const fresh = page.getByRole('region', { name: 'Fresh Problems' });
    await expect(fresh.getByRole('link', { name: /Fresh diamond/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Skill Gaps' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Tutor Notes' })).toHaveCount(0);
    await fresh.getByRole('link', { name: /Fresh diamond/ }).click();
    await expect(page).toHaveURL(`${app.url}${SPA_BASE}/problem?id=fresh-a`);
  });
});

test.describe('quiet day', () => {
  test('the Attention Strip is absent when there is nothing to attend to', async ({ page, goto }) => {
    await goto('/');
    await expect(page.getByRole('heading', { name: 'Right triangle of stars' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Needs attention' })).toHaveCount(0);
  });
});

test.describe('Track cards', () => {
  test.use({ appOptions: { setup: async (root) => {
    await fourTracks(root);
    await put(root, 'content/dsa/loops/topic.json', topicWithChecks);
    await put(root, 'content/dsa/loops/problems/gcd.json', { title: 'Second shape', kind: 'code', statement: 'x' });
    await put(root, 'data/progress/dsa.json', { topics: { loops: { breadthPassed: ['right-triangle'], depthPassed: [] } } });
  } } });

  test('show rhythm days, Mastered / Total and the Current Topic checks, without Topic lists', async ({ page, goto }) => {
    await goto('/');
    const tracks = page.getByRole('main');
    for (const title of ['DSA', 'Web Dev', 'Dev Tools', 'Maths']) await expect(tracks.getByRole('region', { name: title })).toBeVisible();
    const dsa = tracks.getByRole('region', { name: 'DSA' });
    await expect(dsa).toContainText('0 / 2 Topics Mastered');
    await expect(dsa.getByRole('listitem', { name: 'Mon (today): scheduled' })).toBeVisible();
    await expect(dsa.getByRole('listitem', { name: 'Fri: not scheduled' })).toBeVisible();
    await expect(dsa.getByRole('progressbar', { name: 'Breadth Check, Loop pattern printing' })).toHaveAttribute('aria-valuenow', '1');
    await expect(dsa.getByRole('progressbar', { name: 'Breadth Check, Loop pattern printing' })).toHaveAttribute('aria-valuemax', '2');
    await expect(dsa.getByRole('progressbar', { name: 'Depth Check, Loop pattern printing' })).toHaveAttribute('aria-valuenow', '0');
    await expect(dsa.getByText('Arrays')).toHaveCount(0); // locked Topics are not listed here
    const web = tracks.getByRole('region', { name: 'Web Dev' });
    await expect(web.getByRole('listitem', { name: 'Fri: scheduled' })).toBeVisible();
    await expect(web.getByRole('listitem', { name: 'Mon (today): not scheduled' })).toBeVisible();
    await expect(web).toContainText('No Topics yet');
    await dsa.getByRole('link', { name: 'DSA' }).click();
    await expect(page.getByRole('heading', { name: 'DSA', level: 1 })).toBeVisible();
  });
});

test.describe('content diagnostics', () => {
  test.use({ appOptions: { setup: async (root) => {
    await mkdir(join(root, 'content/dsa/broken'), { recursive: true });
    await writeFile(join(root, 'content/dsa/broken/topic.json'), '{ nope');
  } } });

  test('a collapsible banner reports skipped files while valid Tracks keep working', async ({ page, goto }) => {
    await goto('/');
    const summary = page.getByText(/1 content file was skipped/);
    await expect(summary).toBeVisible();
    await expect(page.getByText('content/dsa/broken/topic.json', { exact: false })).toBeHidden();
    await summary.click();
    await expect(page.getByText(/content\/dsa\/broken\/topic.json: invalid JSON/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Right triangle of stars' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'DSA' })).toBeVisible();
  });
});

test.describe('Light Session', () => {
  const depthSetup = async (root) => {
    await put(root, 'content/dsa/loops/topic.json', {
      title: 'Loop pattern printing', order: 1, requires: [],
      breadth: [{ problem: 'right-triangle', shape: 'triangle' }], depth: [{ id: 'why', question: 'Why a nested loop?' }],
    });
  };

  test.describe('Depth Check question', () => {
    test.use({ appOptions: { setup: depthSetup } });

    test('is answered in a focus drawer that saves the answer for Review and finishes the Light Session', async ({ page, app, goto }) => {
      await goto('/');
      await expect(topBar(page).getByText('0-day streak')).toBeVisible();
      await page.getByRole('button', { name: 'Start Light Session' }).click();

      const drawer = page.getByRole('dialog', { name: 'Light Session focus' });
      await expect(drawer.getByRole('heading', { name: 'Why a nested loop?' })).toBeVisible();
      await expect(topBar(page).getByText('1-day streak')).toBeVisible();
      await expect(timer(page)).toBeVisible();
      await expect(drawer.getByLabel(/Your answer/)).toBeFocused();
      await expect(drawer.getByRole('button', { name: 'Save Answer & Finish Light Session' })).toBeDisabled();

      await drawer.getByLabel(/Your answer/).fill('Each row needs its own columns.');
      await drawer.getByRole('button', { name: 'Save Answer & Finish Light Session' }).click();
      await expect(drawer).toHaveCount(0);
      await expect(timer(page)).toHaveCount(0);
      await expect(page.getByRole('status').filter({ hasText: 'Session saved' })).toBeVisible();

      const files = await readdir(join(app.root, 'data/depth-answers'));
      expect(files).toHaveLength(1);
      expect(JSON.parse(await readFile(join(app.root, 'data/depth-answers', files[0]), 'utf8')))
        .toMatchObject({ topicId: 'loops', questionId: 'why', answer: 'Each row needs its own columns.' });
      const today = await app.getJson('/api/today');
      expect(today.activeSession).toBeNull();
      expect(today.streak).toBe(1);
      // Saving an answer never passes the Depth Check.
      expect((await app.getJson('/api/progress')).topics.loops.depth.passed).toBe(0);
    });

    test('Escape closes the drawer without ending the Light Session, and it can be reopened after a reload', async ({ page, goto }) => {
      await goto('/');
      await page.getByRole('button', { name: 'Start Light Session' }).click();
      await expect(page.getByRole('dialog', { name: 'Light Session focus' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(timer(page)).toBeVisible();
      await page.reload();
      await page.getByRole('button', { name: 'Continue Light Session' }).click();
      await expect(page.getByRole('dialog', { name: 'Light Session focus' }).getByRole('heading', { name: 'Why a nested loop?' })).toBeVisible();
    });

    test('cannot be started while another Session is running', async ({ page, app, goto }) => {
      await app.post('/api/sessions', { track: 'dsa', kind: 'full' });
      await goto('/');
      await expect(page.getByRole('button', { name: 'Start Light Session' })).toBeDisabled();
    });
  });

  test.describe('Wrong Path on an earlier Attempt', () => {
    test.use({ appOptions: { setup: async (root) => {
      await put(root, 'data/attempts/right-triangle/old.json', attempt('old', { status: 'closed', createdAt: '2026-12-01T09:00:00' }));
    } } });

    test('navigates straight to that Attempt and counts toward the streak', async ({ page, app, goto }) => {
      await goto('/');
      await page.getByRole('button', { name: 'Start Light Session' }).click();
      await expect(page).toHaveURL(`${app.url}${SPA_BASE}/problem?id=right-triangle&lightAttempt=old`);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(topBar(page).getByText('1-day streak')).toBeVisible();
      expect((await app.getJson('/api/today')).activeSession).toMatchObject({ kind: 'light', track: 'dsa' });
    });
  });

  test.describe('nothing to do', () => {
    test('says so when there is no small task yet', async ({ page, goto }) => {
      await goto('/');
      await page.getByRole('button', { name: 'Start Light Session' }).click();
      await expect(page.getByRole('alert')).toContainText('No small task');
      await expect(timer(page)).toHaveCount(0);
    });
  });
});

test.describe('tiled half-screen', () => {
  test.use({ appOptions: { setup: fourTracks } });

  test('the launchpad does not overflow horizontally at 640px', async ({ page, goto }) => {
    await page.setViewportSize({ width: 640, height: 800 });
    await goto('/');
    await expect(page.getByRole('region', { name: 'Web Dev' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

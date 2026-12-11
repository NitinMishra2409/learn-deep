import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { startServer } from './harness.js';

async function addProblem(app, track, topic, id, problem) {
  const trackDir = join(app.root, 'content', track);
  const topicDir = join(trackDir, topic);
  const problemsDir = join(topicDir, 'problems');
  await mkdir(problemsDir, { recursive: true });
  await writeFile(join(trackDir, 'track.json'), JSON.stringify({ title: track, weight: 1 }));
  await writeFile(join(topicDir, 'topic.json'), JSON.stringify({ title: topic, order: 1 }));
  await writeFile(join(problemsDir, `${id}.json`), JSON.stringify(problem));
}

function clock(iso) {
  let t = new Date(iso).getTime();
  const now = () => new Date(t);
  now.set = (next) => { t = new Date(next).getTime(); };
  return now;
}

test('project Attempt stores and shows a GitHub repo link alongside Wrong Paths', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await addProblem(app, 'web-dev', 'html-basics', 'portfolio', {
    title: 'Personal portfolio page',
    kind: 'project',
    statement: 'Build a static portfolio page and publish it on GitHub.',
  });

  const started = await app.request('POST', '/api/problems/portfolio/attempts');
  assert.equal(started.status, 201);
  const attempt = await started.json();

  const repoUrl = 'https://github.com/octocat/portfolio-site';
  const savedRepo = await app.request('PUT', `/api/problems/portfolio/attempts/${attempt.id}/repo`, { repoUrl });
  assert.equal(savedRepo.status, 200);
  assert.equal((await savedRepo.json()).repoUrl, repoUrl);

  // Bugs use the existing Wrong Path flow; repoUrl must survive subsequent Attempt saves.
  const badBug = await app.request('PATCH', `/api/problems/portfolio/attempts/${attempt.id}`, {
    wrongPaths: [{ description: 'Assumed flex-wrap was on by default', whyItFails: '   ' }],
  });
  assert.equal(badBug.status, 400);

  const savedAttempt = await app.request('PATCH', `/api/problems/portfolio/attempts/${attempt.id}`, {
    firstIdea: 'Semantic header, nav, and project cards',
    wrongPaths: [{ description: 'Assumed flex-wrap was on by default', whyItFails: 'Cards overflowed on mobile widths' }],
    workingApproach: 'Used CSS grid with auto-fit',
    status: 'closed',
  });
  assert.equal(savedAttempt.status, 200);

  const [stored] = await app.getJson('/api/problems/portfolio/attempts');
  assert.equal(stored.repoUrl, repoUrl);
  assert.equal(stored.wrongPaths.length, 1);
  assert.equal(stored.wrongPaths[0].whyItFails, 'Cards overflowed on mobile widths');
  assert.equal(stored.status, 'closed');

  const onDisk = JSON.parse(await readFile(join(app.root, 'data/attempts/portfolio', `${attempt.id}.json`), 'utf8'));
  assert.equal(onDisk.repoUrl, repoUrl);
});

test('project repo URL validation rejects non-GitHub or malformed URLs and non-project Problems', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await addProblem(app, 'web-dev', 'html-basics', 'portfolio', {
    title: 'Portfolio',
    kind: 'project',
    statement: 'Build a portfolio.',
  });

  const attempt = await (await app.request('POST', '/api/problems/portfolio/attempts')).json();
  await app.request('PUT', `/api/problems/portfolio/attempts/${attempt.id}/repo`, {
    repoUrl: 'https://github.com/octocat/good-repo',
  });

  const invalidUrls = [
    '',
    '   ',
    'http://github.com/octocat/repo',
    'https://gitlab.com/octocat/repo',
    'https://github.com/octocat',
    'https://github.com/octocat/repo/tree/main',
    'https://github.com/octocat/repo?tab=readme',
    'https://github.com/octocat/repo#top',
    'https://github.com/octocat/..',
    'https://github.com/-bad/repo',
    'https://github.com/user:pass@github.com/octocat/repo',
    'javascript:alert(1)',
    123,
    null,
  ];
  for (const repoUrl of invalidUrls) {
    const res = await app.request('PUT', `/api/problems/portfolio/attempts/${attempt.id}/repo`, { repoUrl });
    assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(repoUrl)}`);
  }

  // Original valid repoUrl was preserved.
  const [stored] = await app.getJson('/api/problems/portfolio/attempts');
  assert.equal(stored.repoUrl, 'https://github.com/octocat/good-repo');

  // Non-project Problem is refused.
  const codeAttempt = await (await app.request('POST', '/api/problems/right-triangle/attempts')).json();
  const wrongKind = await app.request('PUT', `/api/problems/right-triangle/attempts/${codeAttempt.id}/repo`, {
    repoUrl: 'https://github.com/octocat/repo',
  });
  assert.equal(wrongKind.status, 400);

  // Unknown Problem or Attempt is 404.
  assert.equal((await app.request('PUT', `/api/problems/nope/attempts/${attempt.id}/repo`, {
    repoUrl: 'https://github.com/octocat/repo',
  })).status, 404);
  assert.equal((await app.request('PUT', '/api/problems/portfolio/attempts/nope/repo', {
    repoUrl: 'https://github.com/octocat/repo',
  })).status, 404);
});

test('concurrent repo save and Attempt save do not lose each other', async (t) => {
  const app = await startServer();
  t.after(app.close);
  await addProblem(app, 'web-dev', 'html-basics', 'portfolio', {
    title: 'Portfolio',
    kind: 'project',
    statement: 'Build a portfolio.',
  });
  const attempt = await (await app.request('POST', '/api/problems/portfolio/attempts')).json();

  const [r1, r2] = await Promise.all([
    app.request('PUT', `/api/problems/portfolio/attempts/${attempt.id}/repo`, {
      repoUrl: 'https://github.com/octocat/concurrent',
    }),
    app.request('PATCH', `/api/problems/portfolio/attempts/${attempt.id}`, {
      firstIdea: 'Start with wireframes',
    }),
  ]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);

  const [stored] = await app.getJson('/api/problems/portfolio/attempts');
  assert.equal(stored.repoUrl, 'https://github.com/octocat/concurrent');
  assert.equal(stored.firstIdea, 'Start with wireframes');
});

test('drill Problem creates a fresh practice folder under the injected practice root', async (t) => {
  const practiceRoot = await mkdtemp(join(tmpdir(), 'learn-deep-practice-'));
  t.after(() => rm(practiceRoot, { recursive: true, force: true }));
  const now = clock('2026-12-03T10:15:30.000Z');
  const app = await startServer({ now, practiceRoot });
  t.after(app.close);

  await addProblem(app, 'dev-tools', 'git-basics', 'commit-drill', {
    title: 'Stage hunks cleanly',
    kind: 'drill',
    statement: 'Practice staging only part of a file.',
  });

  const firstRes = await app.post('/api/problems/commit-drill/practice');
  assert.equal(firstRes.status, 201);
  const first = await firstRes.json();
  assert.ok(isAbsolute(first.path));
  assert.equal(dirname(first.path), resolve(practiceRoot));
  assert.match(basename(first.path), /^commit-drill-2026-12-03T10-15-30-000Z$/);
  assert.ok((await stat(first.path)).isDirectory());
  assert.deepEqual(await readdir(first.path), []);

  // A second request even at the exact same timestamp creates a distinct fresh folder.
  const secondRes = await app.post('/api/problems/commit-drill/practice');
  assert.equal(secondRes.status, 201);
  const second = await secondRes.json();
  assert.notEqual(second.path, first.path);
  assert.equal(dirname(second.path), resolve(practiceRoot));
  assert.ok((await stat(second.path)).isDirectory());

  // Wrong commands use the existing Wrong Path flow.
  const attempt = await (await app.request('POST', '/api/problems/commit-drill/attempts')).json();
  const saved = await app.request('PATCH', `/api/problems/commit-drill/attempts/${attempt.id}`, {
    wrongPaths: [{ description: 'git add .', whyItFails: 'Staged all changes instead of a single hunk' }],
  });
  assert.equal(saved.status, 200);
  const [stored] = await app.getJson('/api/problems/commit-drill/attempts');
  assert.equal(stored.wrongPaths[0].description, 'git add .');
});

test('drill practice folder seeds files and runs git init when setup specifies them', async (t) => {
  const app = await startServer();
  t.after(app.close);

  await addProblem(app, 'dev-tools', 'git-rebase', 'rebase-drill', {
    title: 'Interactive rebase',
    kind: 'drill',
    statement: 'Squash two WIP commits into one.',
    setup: {
      files: {
        'README.md': '# Rebase Drill\n',
        'src/app.js': 'console.log("hello");\n',
      },
      gitInit: true,
      // Any shell-like field in content must be completely ignored and never run.
      command: 'touch should-never-exist',
    },
  });

  const res = await app.post('/api/problems/rebase-drill/practice');
  assert.equal(res.status, 201);
  const created = await res.json();
  assert.equal(dirname(created.path), resolve(app.root, 'practice'));
  assert.equal(created.gitInit, true);
  assert.deepEqual(created.files, ['README.md', 'src/app.js']);

  assert.equal(await readFile(join(created.path, 'README.md'), 'utf8'), '# Rebase Drill\n');
  assert.equal(await readFile(join(created.path, 'src/app.js'), 'utf8'), 'console.log("hello");\n');
  assert.ok((await stat(join(created.path, '.git'))).isDirectory());
  await assert.rejects(access(join(created.path, 'should-never-exist')));
});

test('drill setup rejects path traversal, absolute paths, .git writes and non-drill Problems', async (t) => {
  const app = await startServer();
  t.after(app.close);

  const badSetups = [
    { files: { '/tmp/escape.txt': 'nope' } },
    { files: { '../escape.txt': 'nope' } },
    { files: { 'nested/../../escape.txt': 'nope' } },
    { files: { '.git/config': '[core]\n' } },
    { files: { '.git/hooks/pre-commit': '#!/bin/sh\n' } },
    { files: { '': 'empty' } },
    { files: { '.': 'dot' } },
    { files: { 'ok.txt': 42 } },
    { gitInit: 'true' },
  ];

  for (let i = 0; i < badSetups.length; i++) {
    const id = `bad-drill-${i}`;
    await addProblem(app, 'dev-tools', 'git-basics', id, {
      title: `Bad drill ${i}`,
      kind: 'drill',
      statement: 'Bad setup test.',
      setup: badSetups[i],
    });
    const res = await app.post(`/api/problems/${id}/practice`);
    assert.equal(res.status, 400, `expected 400 for setup ${JSON.stringify(badSetups[i])}`);
  }

  // No practice folders should have been created by any rejected setup.
  await assert.rejects(access(join(app.root, 'practice')));

  // Non-drill Problem is refused; unknown Problem is 404.
  assert.equal((await app.post('/api/problems/right-triangle/practice')).status, 400);
  assert.equal((await app.post('/api/problems/nope/practice')).status, 404);
});

test('problem page includes project/drill UI labels and local Gitea README is served', async (t) => {
  const app = await startServer();
  t.after(app.close);

  const page = await (await app.get('/problem?id=right-triangle')).text();
  assert.match(page, /What I assumed/);
  assert.match(page, /Why it broke/);
  assert.match(page, /Command I ran/);
  assert.match(page, /Why it was wrong/);
  assert.match(page, /\/gitea\/README\.md/);

  const giteaReadme = await app.get('/gitea/README.md');
  assert.equal(giteaReadme.status, 200);
  assert.match(await giteaReadme.text(), /Local fake GitHub \(Gitea\)/);
});

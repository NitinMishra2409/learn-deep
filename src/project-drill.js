import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadContent } from './content.js';
import { LearnerError, updateJson } from './learner.js';

const execFileAsync = promisify(execFile);
const giteaReadmeFile = fileURLToPath(new URL('../gitea/README.md', import.meta.url));
const GITHUB_REPO = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)\/([A-Za-z0-9._-]+)$/;

// Routes for project and drill Problems. Returns false when the request is not ours.
// - PUT  /api/problems/:problemId/attempts/:attemptId/repo   (stores repoUrl on Attempt)
// - POST /api/problems/:problemId/practice                   (creates fresh practice folder)
// - GET  /gitea/README.md                                    (local Gitea guide for drills)
export async function handleProjectDrill(req, res, root, { now = () => new Date(), practiceRoot } = {}) {
  const path = new URL(req.url, 'http://localhost').pathname;

  if (req.method === 'GET' && path === '/gitea/README.md') {
    const text = await readFile(giteaReadmeFile, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(text);
    return;
  }

  let m;
  if (req.method === 'PUT' && (m = path.match(/^\/api\/problems\/([\w-]+)\/attempts\/([\w-]+)\/repo$/))) {
    const [, problemId, attemptId] = m;
    const problem = await findProblem(root, problemId);
    if (!problem) throw new LearnerError(404, `No Problem "${problemId}"`);
    if (problem.kind !== 'project') throw new LearnerError(400, 'Only project Problems store a GitHub repo link');

    const body = await readBody(req);
    const repoUrl = validateGitHubRepoUrl(body?.repoUrl);
    const attemptFile = join(root, 'data', 'attempts', problemId, `${attemptId}.json`);
    try {
      const updated = await updateJson(attemptFile, (attempt) => ({
        ...attempt,
        repoUrl,
        updatedAt: now().toISOString(),
      }));
      return json(res, 200, updated);
    } catch (err) {
      if (err.code === 'ENOENT') throw new LearnerError(404, `No Attempt "${attemptId}" on this Problem`);
      throw err;
    }
  }

  if (req.method === 'POST' && (m = path.match(/^\/api\/problems\/([\w-]+)\/practice$/))) {
    const [, problemId] = m;
    const problem = await findProblem(root, problemId);
    if (!problem) throw new LearnerError(404, `No Problem "${problemId}"`);
    if (problem.kind !== 'drill') throw new LearnerError(400, 'Only drill Problems can create a practice folder');

    const setup = validateSetup(problem.setup);
    const baseDir = resolve(practiceRoot ?? join(root, 'practice'));
    const folder = await createPracticeFolder(baseDir, problemId, now(), setup);
    return json(res, 201, { path: folder, problemId, gitInit: setup.gitInit });
  }

  return false;
}

async function findProblem(root, id) {
  return (await loadContent(join(root, 'content'))).problems.get(id);
}

function validateGitHubRepoUrl(value) {
  if (typeof value !== 'string') throw new LearnerError(400, 'repoUrl must look like https://github.com/<owner>/<repo>');
  const trimmed = value.trim();
  const match = trimmed.match(GITHUB_REPO);
  if (!match || match[2] === '.' || match[2] === '..') {
    throw new LearnerError(400, 'repoUrl must look like https://github.com/<owner>/<repo>');
  }
  return trimmed;
}

function validateSetup(setup) {
  if (setup === undefined || setup === null) return { files: [], gitInit: false };
  if (typeof setup !== 'object' || Array.isArray(setup)) {
    throw new LearnerError(400, 'Problem "setup" must be an object');
  }
  const gitInit = setup.gitInit ?? false;
  if (typeof gitInit !== 'boolean') throw new LearnerError(400, '"setup.gitInit" must be a boolean');

  const files = [];
  if (setup.files !== undefined) {
    if (!setup.files || typeof setup.files !== 'object' || Array.isArray(setup.files)) {
      throw new LearnerError(400, '"setup.files" must be an object mapping relative paths to file text');
    }
    for (const [relPath, content] of Object.entries(setup.files)) {
      if (typeof content !== 'string') {
        throw new LearnerError(400, `"setup.files[${relPath}]" must be text`);
      }
      assertSafeRelativePath(relPath);
      files.push([relPath, content]);
    }
  }
  return { files, gitInit };
}

function assertSafeRelativePath(relPath) {
  if (typeof relPath !== 'string' || relPath === '' || relPath.includes('\0')) {
    throw new LearnerError(400, 'Setup file path must be a non-empty relative path');
  }
  if (isAbsolute(relPath) || relPath.startsWith('/') || relPath.startsWith('\\') || /^[A-Za-z]:/.test(relPath)) {
    throw new LearnerError(400, `Setup file path "${relPath}" must not be absolute`);
  }
  const segments = relPath.split(/[/\\]/);
  if (segments.some((s) => s === '' || s === '.' || s === '..' || s === '.git')) {
    throw new LearnerError(400, `Setup file path "${relPath}" contains a disallowed path segment`);
  }
}

async function createPracticeFolder(baseDir, problemId, date, { files, gitInit }) {
  await mkdir(baseDir, { recursive: true });
  const stamp = date.toISOString().replace(/[:.]/g, '-');
  const folder = await mkdirUnique(baseDir, `${problemId}-${stamp}`);
  try {
    for (const [relPath, content] of files) {
      const target = resolve(folder, relPath);
      const rel = relative(folder, target);
      if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
        throw new LearnerError(400, `Setup file path "${relPath}" escapes the practice folder`);
      }
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content, 'utf8');
    }
    if (gitInit) {
      await execFileAsync('git', ['init'], { cwd: folder });
    }
    return folder;
  } catch (err) {
    await rm(folder, { recursive: true, force: true });
    throw err;
  }
}

async function mkdirUnique(baseDir, prefix) {
  for (let n = 1; ; n++) {
    const candidate = join(baseDir, n === 1 ? prefix : `${prefix}-${n}`);
    try {
      await mkdir(candidate);
      return candidate;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
}

async function readBody(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  try {
    return JSON.parse(text);
  } catch {
    throw new LearnerError(400, 'Body must be JSON');
  }
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

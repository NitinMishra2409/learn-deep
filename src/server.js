import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from './content.js';
import { LearnerError, listAttempts, saveAttempt, startAttempt } from './learner.js';
import { handlePhotos } from './photos.js';
import { handleSessions } from './sessions.js';
import { handleLight } from './light.js';
import { handleProjectDrill } from './project-drill.js';
import { createAsk } from './ask.js';
import { handleRun } from './runner.js';
import { handleProgress } from './progress.js';
import { handleFresh } from './fresh.js';
import { revealSolution } from './solution.js';
import { handleReview } from './review.js';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

// `root` holds content/ (Tracks, Topics, Problems) and data/ (learner files).
// `now` is injectable so tests can fix "today".
export function createServer(root, { now = () => new Date(), askFetch, practiceRoot } = {}) {
  const handleAsk = createAsk(root, { now, askFetch });
  const contentDir = join(root, 'content');
  const dataDir = join(root, 'data');
  return http.createServer(async (req, res) => {
    try {
      if (await handleAsk(req, res) !== false) return;
      const path = new URL(req.url, 'http://localhost').pathname;
      let m;
      if (await handleReview(req, res, root) !== false) return;
      if (await handleLight(req, res, root, now) !== false) return;
      if (path.startsWith('/api/sessions') || path === '/api/today') {
        if (await handleSessions(req, res, root, now) !== false) return;
      }
      if (await handleProgress(req, res, root) !== false) return;
      if (await handleFresh(req, res, root, readBody) !== false) return;
      if (path.includes('/photos') && await handlePhotos(req, res, dataDir) !== false) return;
      if (path.endsWith('/run') && await handleRun(req, res, root) !== false) return;
      if (await handleProjectDrill(req, res, root, { now, practiceRoot }) !== false) return;
      if (req.method === 'GET' && path === '/api/tracks') {
        const { tracks, errors } = await loadContent(contentDir);
        return json(res, 200, { tracks, errors });
      }
      if (req.method === 'GET' && (m = path.match(/^\/api\/problems\/([\w-]+)$/))) {
        const problem = await findProblem(contentDir, m[1]);
        if (!problem) return json(res, 404, { error: `No Problem "${m[1]}"` });
        const { solution, tests, ...visible } = problem; // the reference solution and test cases are never served here
        return json(res, 200, visible);
      }
      if (req.method === 'GET' && (m = path.match(/^\/api\/problems\/([\w-]+)\/solution$/))) return json(res, 200, await revealSolution(root, m[1]));
      if ((m = path.match(/^\/api\/problems\/([\w-]+)\/attempts(?:\/([\w-]+))?$/))) {
        const [, problemId, attemptId] = m;
        if (!(await findProblem(contentDir, problemId))) return json(res, 404, { error: `No Problem "${problemId}"` });
        if (req.method === 'GET' && !attemptId) return json(res, 200, await listAttempts(dataDir, problemId));
        if (req.method === 'POST' && !attemptId) return json(res, 201, await startAttempt(dataDir, problemId));
        if (req.method === 'PATCH' && attemptId) {
          return json(res, 200, await saveAttempt(dataDir, problemId, attemptId, await readBody(req)));
        }
      }
      if (req.method === 'GET' && (path === '/' || path === '/problem')) {
        const page = path === '/' ? 'index.html' : 'problem.html';
        return send(res, 200, 'text/html; charset=utf-8', await readFile(join(publicDir, page)));
      }
      send(res, 404, 'text/plain', 'Not found');
    } catch (err) {
      if (err instanceof LearnerError) return json(res, err.status, { error: err.message });
      console.error(err);
      send(res, 500, 'text/plain', String(err));
    }
  });
}

async function findProblem(contentDir, id) {
  return (await loadContent(contentDir)).problems.get(id);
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
  send(res, status, 'application/json', JSON.stringify(body));
}

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type });
  res.end(body);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const root = fileURLToPath(new URL('..', import.meta.url));
  // Localhost only: this app is never exposed to the network.
  createServer(root).listen(port, '127.0.0.1', () => console.log(`learn-deep on http://localhost:${port}`));
}

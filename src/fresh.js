import { join } from 'node:path';
import { LearnerError, listAttempts, saveAttempt, startAttempt, updateJson } from './learner.js';
import { nextFreshProblem } from './mastery.js';
import { loadProgress } from './progress.js';

const starting = new Set();

// Fresh Problems: selection and guards also cover direct Problem URLs.
// GET /api/topics/<topic>/fresh -> { problem } (null when none).
// GET /api/problems/<problem>/attempts/<attempt>/wrong-paths -> { wrongPaths }.
// Fresh Attempt PATCH requires outcome: passed|failed when closing.
export async function handleFresh(req, res, root, readBody) {
  const path = new URL(req.url, 'http://localhost').pathname;
  const topicRoute = path.match(/^\/api\/topics\/([\w-]+)\/fresh$/);
  const problemRoute = path.match(/^\/api\/problems\/([\w-]+)(\/.*)?$/);
  if (!topicRoute && !problemRoute) return false;
  const { topics, problems } = await loadProgress(root);
  const dataDir = join(root, 'data');

  if (topicRoute && req.method === 'GET') {
    const topicId = topicRoute[1];
    if (!topics[topicId]) throw new LearnerError(404, `No Topic "${topicId}"`);
    const candidates = [...problems.values()].filter((p) => p.topic === topicId);
    const attemptedIds = [];
    for (const p of candidates) {
      if ((await listAttempts(dataDir, p.id)).length) attemptedIds.push(p.id);
    }
    const problem = nextFreshProblem(candidates, topics[topicId].status, attemptedIds);
    if (!problem) return json(res, 200, { problem: null });
    const { solution, ...visible } = problem;
    return json(res, 200, { problem: visible });
  }

  const problem = problems.get(problemRoute?.[1]);
  if (!problem) return false;
  const attempts = await listAttempts(dataDir, problem.id);
  const openFresh = problem.fresh === true && attempts.some((a) => a.status === 'open');
  const related = [...problems.values()].filter((p) => p.track === problem.track && p.topic === problem.topic);
  if (problemRoute[2]?.startsWith('/attempts') && !openFresh
    && !(req.method === 'POST' && problemRoute[2] === '/attempts')) {
    for (const p of related) {
      if (p.fresh === true && p.id !== problem.id
        && (await listAttempts(dataDir, p.id)).some((a) => a.status === 'open')) {
        throw new LearnerError(403, 'Old Wrong Paths unlock after closing the Fresh Attempt');
      }
    }
  }
  if (problem.fresh !== true) return false;
  if (!attempts.length && topics[problem.topic].status !== 'mastered') {
    throw new LearnerError(403, 'Fresh Problems require a Mastered Topic');
  }
  const historyRoute = problemRoute[2]?.match(/^\/attempts\/([\w-]+)\/wrong-paths$/);
  if (req.method === 'GET' && historyRoute) {
    const attempt = attempts.find((a) => a.id === historyRoute[1]);
    if (!attempt) throw new LearnerError(404, 'No such Fresh Attempt');
    if (attempt.status !== 'closed') {
      throw new LearnerError(403, 'Old Wrong Paths unlock after closing the Fresh Attempt');
    }
    const wrongPaths = [];
    for (const p of related) {
      for (const a of await listAttempts(dataDir, p.id)) {
        if ((p.id === problem.id && a.id === attempt.id) || a.createdAt > attempt.createdAt) continue;
        for (const w of a.wrongPaths) wrongPaths.push({ problemId: p.id, attemptId: a.id, ...w });
      }
    }
    return json(res, 200, { wrongPaths });
  }
  if (req.method === 'GET' && problemRoute[2] === '/attempts' && attempts.some((a) => a.status === 'open')) {
    return json(res, 200, attempts.filter((a) => a.status === 'open'));
  }
  if (req.method === 'POST' && problemRoute[2] === '/attempts') {
    const key = join(dataDir, 'attempts', problem.id);
    if (starting.has(key)) throw new LearnerError(409, 'This Fresh Attempt is already starting');
    starting.add(key);
    try {
      if ((await listAttempts(dataDir, problem.id)).length) {
        throw new LearnerError(409, 'This Problem already has an Attempt; resume it instead');
      }
      return json(res, 201, await startAttempt(dataDir, problem.id));
    } finally {
      starting.delete(key);
    }
  }
  const attemptRoute = problemRoute[2]?.match(/^\/attempts\/([\w-]+)$/);
  if (req.method === 'PATCH' && attemptRoute) {
    const fields = await readBody(req);
    const saved = await saveAttempt(dataDir, problem.id, attemptRoute[1], fields, async (attempt) => {
      if (attempt.status === 'closed') throw new LearnerError(409, 'This Fresh Attempt is already closed');
      if (fields.status === 'closed' && !fields.outcome) {
        throw new LearnerError(400, 'Closing a Fresh Attempt requires an "outcome": "passed" or "failed"');
      }
      if (fields.status === 'closed' && fields.outcome === 'failed') {
        // Record the Skill Gap before releasing the closed Attempt's Wrong Paths.
        await updateJson(join(dataDir, 'progress', `${problem.track}.json`), (progress) => ({
          ...progress,
          topics: { ...progress.topics, [problem.topic]: { ...progress.topics?.[problem.topic], skillGap: true } },
        }));
      }
    });
    return json(res, 200, saved);
  }
  return false;
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadContent } from './content.js';
import { topicStatuses } from './mastery.js';

// Progress (ADR 0001): data/progress/<track-id>.json, one file per Track,
// Checks are written by the tutor in Review; failed Fresh Attempts set skillGap:
//   { "topics": { "<topic-id>": { "breadthPassed": ["<problem-id>"], "depthPassed": ["<question-id>"], "skillGap": false } } }
// A missing file means nothing passed yet.

// Topic status for every Topic, see topicStatuses in mastery.js.
export async function loadProgress(root) {
  const { tracks, problems } = await loadContent(join(root, 'content'));
  const progress = {};
  for (const track of tracks) {
    try {
      progress[track.id] = JSON.parse(await readFile(join(root, 'data', 'progress', `${track.id}.json`), 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') throw new Error(`data/progress/${track.id}.json: ${err.message}`);
    }
  }
  return { topics: topicStatuses(tracks, progress), problems, tracks, progress };
}

// GET /api/progress, and refuses every /api/problems/<id> route while the
// Problem's Topic is locked. Returns false when the request is not ours.
export async function handleProgress(req, res, root) {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (req.method === 'GET' && path === '/api/progress') {
    return json(res, 200, { topics: (await loadProgress(root)).topics });
  }
  const m = path.match(/^\/api\/problems\/([\w-]+)(\/|$)/);
  if (!m) return false;
  const { topics, problems } = await loadProgress(root);
  const topic = topics[problems.get(m[1])?.topic];
  if (topic?.status !== 'locked') return false;
  return json(res, 403, { error: `This Problem's Topic is locked: ${topic.lockedBy.join('; ')}` });
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

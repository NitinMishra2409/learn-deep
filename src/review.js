import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { listAttempts } from './learner.js';
import { loadProgress } from './progress.js';
import { json } from './http.js';

const hasText = (v) => typeof v === 'string' && v.trim() !== '';

// GET /api/review[?detail=1]. Tutor file edits are read on every request, including Attempts whose
// content was removed.
//   count, attempts   always, unchanged: every Attempt without reviewed:true, as { problemId, attemptId }
//   (with ?detail=1 only, so the legacy body is byte-identical without it)
//   tutorNotesItems   Attempts with non-blank tutorNotes, newest first:
//                     { problemId, attemptId, track, trackTitle, topic, topicTitle, problemTitle,
//                       tutorNotes, reviewed, status, updatedAt }   (reviewed is a strict boolean)
//   depthAnswers      saved Light Session Depth Check answers, newest first:
//                     { id, track, trackTitle, topicId, topicTitle, questionId, question, answer,
//                       createdAt }
// Sealed Fresh history (src/fresh.js, src/activity.js) never appears in the enriched lists:
// while a Fresh Attempt is open on a Topic, every OTHER Problem of that Topic is left out, and
// Problems of locked Topics or unknown Problems carry no metadata so they are left out too.
export async function handleReview(req, res, root) {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET' || url.pathname !== '/api/review') return false;
  let folders;
  try {
    folders = await readdir(join(root, 'data', 'attempts'), { withFileTypes: true });
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    folders = [];
  }
  const attempts = [];
  const byProblem = new Map();
  for (const folder of folders.filter((entry) => entry.isDirectory())) {
    const list = await listAttempts(join(root, 'data'), folder.name);
    byProblem.set(folder.name, list);
    for (const attempt of list) {
      if (attempt.reviewed !== true) attempts.push({ problemId: folder.name, attemptId: attempt.id });
    }
  }
  // Plain GET keeps the exact legacy body { count, attempts }; the Review Hub asks for ?detail=1.
  if (url.searchParams.get('detail') !== '1') return json(res, 200, { count: attempts.length, attempts });
  const { tutorNotesItems, depthAnswers } = await enrich(root, byProblem);
  return json(res, 200, { count: attempts.length, attempts, tutorNotesItems, depthAnswers });
}

async function enrich(root, byProblem) {
  const { topics: statuses, problems, tracks } = await loadProgress(root);
  const trackTitle = new Map(tracks.map((t) => [t.id, t.title]));
  const topicTitle = new Map(tracks.flatMap((t) => t.topics.map((topic) => [topic.id, topic.title])));
  const visible = (problem) => problem && statuses[problem.topic]?.status !== 'locked';

  const sealedTopics = new Set();
  for (const [id, list] of byProblem) {
    const p = problems.get(id);
    if (visible(p) && p.fresh === true && list.some((a) => a.status === 'open')) sealedTopics.add(`${p.track}/${p.topic}`);
  }

  const tutorNotesItems = [];
  for (const [id, list] of byProblem) {
    const p = problems.get(id);
    if (!visible(p)) continue;
    const ownsSeal = p.fresh === true && list.some((a) => a.status === 'open');
    if (sealedTopics.has(`${p.track}/${p.topic}`) && !ownsSeal) continue;
    for (const a of list) {
      if (!hasText(a.tutorNotes)) continue;
      tutorNotesItems.push({
        problemId: id, attemptId: a.id, track: p.track, trackTitle: trackTitle.get(p.track) ?? p.track,
        topic: p.topic, topicTitle: topicTitle.get(p.topic) ?? p.topic, problemTitle: p.title ?? id,
        tutorNotes: a.tutorNotes, reviewed: a.reviewed === true, status: a.status ?? 'open',
        updatedAt: a.updatedAt ?? a.createdAt ?? null,
      });
    }
  }
  tutorNotesItems.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return { tutorNotesItems, depthAnswers: await loadDepthAnswers(root, statuses, trackTitle, topicTitle) };
}

async function loadDepthAnswers(root, statuses, trackTitle, topicTitle) {
  const dir = join(root, 'data', 'depth-answers');
  let files;
  try {
    files = await readdir(dir);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return [];
  }
  const out = [];
  for (const file of files.filter((f) => f.endsWith('.json'))) {
    let a;
    try {
      a = JSON.parse(await readFile(join(dir, file), 'utf8'));
    } catch {
      continue; // partial or hand-edited file: skip rather than fail the hub
    }
    if (!a || typeof a !== 'object' || !hasText(a.answer) || statuses[a.topicId]?.status === 'locked') continue;
    out.push({
      id: a.id ?? file.replace(/\.json$/, ''), track: a.track, trackTitle: trackTitle.get(a.track) ?? a.track,
      topicId: a.topicId, topicTitle: topicTitle.get(a.topicId) ?? a.topicId, questionId: a.questionId,
      question: a.question ?? '', answer: a.answer, createdAt: a.createdAt ?? null,
    });
  }
  return out.sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)));
}

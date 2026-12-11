import { join } from 'node:path';
import { listAttempts } from './learner.js';
import { nextFreshProblem } from './mastery.js';
import { loadProgress } from './progress.js';
import { json } from './http.js';

const hasText = (v) => typeof v === 'string' && v.trim() !== '';

// Learner Activity Summary: GET /api/activity. One request answers "what has the learner
// done on each Problem?" for Today, the Track roadmap, Review hub and Command palette,
// instead of one Attempts request per Problem.
//
//   problems: { [problemId]: {                    // only Problems of unlocked Topics
//     track, topic, fresh,                        // fresh: authored as a Fresh Problem
//     openAttemptId,                              // string | null
//     attemptCount, wrongPathCount,
//     hasTutorNotes,                              // any Attempt has non-blank tutorNotes
//     needsFollowUp,                              // tutorNotes on an Attempt not yet reviewed:true
//     sealed } }                                  // true: see below
//   openAttempts: [{ problemId, attemptId, track, topic, updatedAt }]   // newest activity first
//   attention: {
//     skillGaps:     [{ track, topic }],
//     freshProblems: [{ track, topic, problemId }],   // available on Mastered Topics
//     tutorNotes:    [{ track, topic, problemId, attemptId }] }  // unreviewed Attempts with notes
//
// Sealed Fresh Problem history: while a Fresh Attempt is open on a Topic, every other
// Problem of that Topic is `sealed: true` with zeroed counts, no open Attempt and no notes,
// exactly as the Attempt routes refuse them (src/fresh.js). Nothing about them leaks here.
export async function handleActivity(req, res, root) {
  if (req.method !== 'GET' || new URL(req.url, 'http://localhost').pathname !== '/api/activity') return false;
  return json(res, 200, await learnerActivity(root));
}

export async function learnerActivity(root) {
  const { topics: statuses, problems: all, tracks } = await loadProgress(root);
  const dataDir = join(root, 'data');
  const attemptsOf = new Map();
  const visible = [...all.values()].filter((p) => statuses[p.topic].status !== 'locked');
  for (const p of visible) attemptsOf.set(p.id, await listAttempts(dataDir, p.id));

  const sealedTopics = new Set(visible
    .filter((p) => p.fresh === true && attemptsOf.get(p.id).some((a) => a.status === 'open'))
    .map((p) => `${p.track}/${p.topic}`));

  const problems = {};
  const openAttempts = [];
  const tutorNotes = [];
  for (const p of visible) {
    const sealed = sealedTopics.has(`${p.track}/${p.topic}`) && !(p.fresh === true && attemptsOf.get(p.id).some((a) => a.status === 'open'));
    const attempts = sealed ? [] : attemptsOf.get(p.id);
    const open = attempts.find((a) => a.status === 'open');
    const noted = attempts.filter((a) => hasText(a.tutorNotes));
    problems[p.id] = {
      track: p.track,
      topic: p.topic,
      fresh: p.fresh === true,
      openAttemptId: open?.id ?? null,
      attemptCount: attempts.length,
      wrongPathCount: attempts.reduce((n, a) => n + (a.wrongPaths?.length ?? 0), 0),
      hasTutorNotes: noted.length > 0,
      needsFollowUp: noted.some((a) => a.reviewed !== true),
      sealed,
    };
    if (open) openAttempts.push({ problemId: p.id, attemptId: open.id, track: p.track, topic: p.topic, updatedAt: open.updatedAt ?? open.createdAt });
    for (const a of noted) if (a.reviewed !== true) tutorNotes.push({ track: p.track, topic: p.topic, problemId: p.id, attemptId: a.id });
  }
  openAttempts.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

  const skillGaps = [];
  const freshProblems = [];
  for (const track of tracks) {
    for (const topic of track.topics) {
      const status = statuses[topic.id].status;
      if (status === 'skill-gap') skillGaps.push({ track: track.id, topic: topic.id });
      if (status !== 'mastered' || sealedTopics.has(`${track.id}/${topic.id}`)) continue;
      const candidates = [...all.values()].filter((p) => p.track === track.id && p.topic === topic.id);
      const attemptedIds = candidates.filter((p) => attemptsOf.get(p.id)?.length).map((p) => p.id);
      const fresh = nextFreshProblem(candidates, status, attemptedIds);
      if (fresh) freshProblems.push({ track: track.id, topic: topic.id, problemId: fresh.id });
    }
  }
  return { problems, openAttempts, attention: { skillGaps, freshProblems, tutorNotes } };
}

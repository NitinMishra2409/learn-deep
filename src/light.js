import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { loadProgress } from './progress.js';
import { listAttempts, LearnerError, writeJsonAtomic } from './learner.js';
import { localDate, startSession } from './sessions.js';

// One file per answer for the tutor to judge in Review. This never writes Progress.
// data/depth-answers/<id>.json: { id, track, topicId, questionId, question, answer, createdAt }.
export async function handleLight(req, res, root, now) {
  if (req.method !== 'POST' || !['/api/light', '/api/light/answers'].includes(req.url)) return false;
  const { topics, problems, tracks, progress } = await loadProgress(root);
  const depthTasks = tracks.flatMap((track) => track.topics.flatMap((topic) => {
    if (!['current', 'mastered', 'skill-gap'].includes(topics[topic.id].status)) return [];
    const passed = progress[track.id]?.topics?.[topic.id]?.depthPassed ?? [];
    return topic.depth.filter((q) => !passed.includes(q.id)).map((q) => ({
      kind: 'depth', track: track.id, topicId: topic.id, questionId: q.id, question: q.question,
    }));
  }));

  if (req.url === '/api/light/answers') {
    const fields = await readBody(req);
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)
      || Object.keys(fields).some((key) => !['topicId', 'questionId', 'answer'].includes(key))
      || typeof fields.answer !== 'string' || !fields.answer.trim()) {
      throw new LearnerError(400, 'Send topicId, questionId and a non-empty answer; only the tutor can pass a Depth Check');
    }
    const task = depthTasks.find((q) => q.topicId === fields.topicId && q.questionId === fields.questionId);
    if (!task) throw new LearnerError(400, 'Choose an unpassed Depth question from an accessible Topic');
    const { kind, ...question } = task;
    const answer = { id: randomUUID(), ...question, answer: fields.answer, createdAt: now().toISOString() };
    await writeJsonAtomic(join(root, 'data', 'depth-answers', `${answer.id}.json`), answer);
    return json(res, 201, answer);
  }

  // Deterministic order: Problem id, newest Attempt from a prior local day, then Depth questions in content order.
  let task;
  for (const problem of [...problems.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    if (topics[problem.topic].status === 'locked') continue;
    const attempts = await listAttempts(join(root, 'data'), problem.id);
    const attempt = attempts.find((a) => localDate(new Date(a.createdAt)) < localDate(now()));
    if (!attempt) continue;
    task = {
      kind: 'wrong-path', track: problem.track, problemId: problem.id, attemptId: attempt.id,
      href: `/problem?id=${encodeURIComponent(problem.id)}&lightAttempt=${encodeURIComponent(attempt.id)}`,
    };
    break;
  }
  task ??= depthTasks[0];
  if (!task) throw new LearnerError(409, 'No small task available for a Light Session yet');
  const session = await startSession(root, task.track, 'light', now);
  return json(res, 201, { task, session });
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

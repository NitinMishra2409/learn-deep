import { join } from 'node:path';
import { loadContent } from './content.js';
import { LearnerError, listAttempts } from './learner.js';

// Solution gate: what the learner still has to write before the reference
// solution unlocks, given all Attempts on the Problem. Empty list = unlocked.
// Unlocked when any Attempt has a non-empty First Idea and at least one Wrong
// Path, or is marked solved (`solved: true`, set by the tutor in the file).
// Pure, so the Mastery rules can reuse it.
export function solutionMissing(attempts) {
  const missing = (a) => [
    ...(a.firstIdea?.trim() ? [] : ['a First Idea']),
    ...(a.wrongPaths?.length ? [] : ['at least one Wrong Path']),
  ];
  if (attempts.some((a) => a.solved === true || missing(a).length === 0)) return [];
  // Report against the newest Attempt (the one being worked on).
  return attempts.length ? missing(attempts[0]) : ['a First Idea', 'at least one Wrong Path'];
}

// GET /api/problems/<id>/solution -> { solution }, or 403 saying what is missing.
export async function revealSolution(root, problemId) {
  const problem = (await loadContent(join(root, 'content'))).problems.get(problemId);
  if (!problem) throw new LearnerError(404, `No Problem "${problemId}"`);
  if (!problem.solution) throw new LearnerError(404, 'This Problem has no reference solution');
  const missing = solutionMissing(await listAttempts(join(root, 'data'), problemId));
  if (missing.length) throw new LearnerError(403, `The reference solution unlocks after you write ${missing.join(' and ')}.`);
  return { solution: problem.solution };
}

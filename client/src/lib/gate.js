// Solution gate and Ask mode, derived from the learner's Attempts. These mirror the server
// rules (src/solution.js, src/ask.js) so the UI can show them before the server is asked.
// `attempts` is newest first, like GET /api/problems/:id/attempts.

// What the learner still has to write before the Reference Solution unlocks. [] = unlocked.
export function solutionMissing(attempts) {
  const missing = (a) => [
    ...(a.firstIdea?.trim() ? [] : ['a First Idea']),
    ...(a.wrongPaths?.length ? [] : ['at least one Wrong Path']),
  ];
  if (attempts.some((a) => a.solved === true || missing(a).length === 0)) return [];
  return attempts.length ? missing(attempts[0]) : ['a First Idea', 'at least one Wrong Path'];
}

// The visual unlock checklist: [{ id, label, done }] plus `unlocked`.
export function unlockChecklist(attempts) {
  const missing = solutionMissing(attempts);
  return {
    unlocked: missing.length === 0,
    solvedByTutor: attempts.some((a) => a.solved === true),
    items: [
      { id: 'first-idea', label: 'A First Idea', done: !missing.includes('a First Idea') },
      { id: 'wrong-path', label: 'At least one Wrong Path', done: !missing.includes('at least one Wrong Path') },
    ],
  };
}

// Mode of Ask for a Problem (the Ask drawer pill):
//   'first-idea'  an open Attempt without a First Idea: Ask refuses until one is written
//   'hint'        an open Attempt, or the Reference Solution still locked: guiding questions only
//   'full'        no open Attempt and the gate is open: full answers
export function askMode(attempts) {
  const open = attempts.find((a) => a.status === 'open');
  if (open && !open.firstIdea?.trim()) return 'first-idea';
  if (open || solutionMissing(attempts).length > 0) return 'hint';
  return 'full';
}

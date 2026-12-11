// Pure rules behind the Today launchpad (unit-tested without a browser).
//
// Inputs come from three read models:
//   tracks        GET /api/tracks    [{ id, title, weight, topics: [{ id, title, problems: [{ id, title, kind }] }] }]
//   topics        GET /api/progress  .topics  { [topicId]: { status, breadth, depth } }
//   activity      GET /api/activity  (see src/activity.js)

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function findProblem(tracks, problemId) {
  for (const track of tracks) {
    for (const topic of track.topics) {
      const problem = topic.problems.find((p) => p.id === problemId);
      if (problem) return { track, topic, problem };
    }
  }
  return null;
}

// The next Problem to open in `topic`: not a Fresh Problem (those are offered separately),
// not sealed, never attempted. `fallbackToAny` lets a Skill Gap repair revisit an old Problem.
export function nextUnattempted(topic, problems, { fallbackToAny = false } = {}) {
  const usable = topic.problems.filter((p) => problems[p.id] && !problems[p.id].fresh && !problems[p.id].sealed);
  return usable.find((p) => problems[p.id].attemptCount === 0)
    ?? (fallbackToAny ? usable[0] : undefined)
    ?? null;
}

// Smart "Up Next": the highest-priority next action inside the chosen scope.
//   1. an open Attempt (resume it)                       mode 'resume'
//   2. an active Skill Gap on the Track                  mode 'repair'
//   3. the next unattempted Problem of the Track's
//      Current Topic                                      mode 'start'
// `override` is a Track id the learner picked; without it the scope is every Track for the
// open-Attempt rule and today's weight-suggested Track for the rest.
// Returns { mode, track, topic?, problem?, attemptId? } or { mode: 'idle' } when there are no Tracks.
export function upNext({ tracks, topics, activity, suggested = [], override = null }) {
  const open = activity.openAttempts.find((a) => !override || a.track === override);
  if (open) {
    const found = findProblem(tracks, open.problemId);
    if (found) return { mode: 'resume', ...found, attemptId: open.attemptId };
  }
  const track = tracks.find((t) => t.id === override)
    ?? tracks.find((t) => t.id === suggested[0])
    ?? tracks[0];
  if (!track) return { mode: 'idle' };
  const gap = track.topics.find((t) => topics[t.id]?.status === 'skill-gap');
  if (gap) return { mode: 'repair', track, topic: gap, problem: nextUnattempted(gap, activity.problems, { fallbackToAny: true }) };
  const current = track.topics.find((t) => topics[t.id]?.status === 'current');
  return { mode: 'start', track, topic: current ?? null, problem: current ? nextUnattempted(current, activity.problems) : null };
}

// Where to send the learner for a chosen Problem (app-relative), or the Track page.
export function openTarget(step) {
  return step.problem ? `/problem?id=${encodeURIComponent(step.problem.id)}` : `/tracks/${step.track.id}`;
}

// Per-Track card numbers. `Mastered / Total` counts Mastered Topics only; a Skill Gap is
// a Topic that was Mastered and then failed a Fresh Problem, so it is shown separately.
export function trackSummary(track, topics) {
  const status = (topic) => topics[topic.id]?.status;
  const current = track.topics.find((t) => status(t) === 'current') ?? null;
  return {
    total: track.topics.length,
    mastered: track.topics.filter((t) => status(t) === 'mastered').length,
    skillGaps: track.topics.filter((t) => status(t) === 'skill-gap').length,
    current,
    breadth: current ? topics[current.id].breadth : null,
    depth: current ? topics[current.id].depth : null,
  };
}

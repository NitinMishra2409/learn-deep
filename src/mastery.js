// Mastery rules: pure logic, no file access.
//
// `tracks` is loadContent's list; each Topic carries its checks from topic.json:
//   breadth: [{ problem: '<problem-id>', shape: '<shape>' }, ...]  (Breadth Check)
//   depth:   [{ id: '<question-id>', question: '<why/edge-case question>' }, ...]  (Depth Check)
// `progress` is { <track-id>: <Progress file> }, each written by the tutor in Review:
//   { topics: { <topic-id>: { breadthPassed: [problem ids], depthPassed: [question ids], skillGap: bool } } }
//
// Returns { <topic-id>: { status, lockedBy: [reasons], breadth: { passed, total }, depth: { passed, total }, breadthPassed: [ids], depthPassed: [ids] } }.
// status: 'mastered' (both checks passed), 'skill-gap' (mastered, then a Fresh
// Problem failed), 'current' (open to study) or 'locked'.
export function topicStatuses(tracks, progress) {
  const result = {};
  const mastered = new Set();
  const titles = {};
  for (const track of tracks) {
    for (const topic of track.topics) {
      const state = progress[track.id]?.topics?.[topic.id] ?? {};
      const breadth = count(topic.breadth.map((b) => b.problem), state.breadthPassed);
      const depth = count(topic.depth.map((d) => d.id), state.depthPassed);
      if (breadth.total > 0 && depth.total > 0 && breadth.passed === breadth.total && depth.passed === depth.total) mastered.add(topic.id);
      titles[topic.id] = topic.title;
      // breadthPassed / depthPassed: which individual Checks are passed (ids of Breadth Check Problems / Depth Check questions).
      result[topic.id] = {
        status: state.skillGap ? 'skill-gap' : 'mastered', lockedBy: [], breadth, depth,
        breadthPassed: topic.breadth.map((b) => b.problem).filter((id) => state.breadthPassed?.includes(id)),
        depthPassed: topic.depth.map((d) => d.id).filter((id) => state.depthPassed?.includes(id)),
      };
    }
  }
  for (const track of tracks) {
    track.topics.forEach((topic, i) => {
      if (mastered.has(topic.id)) return; // a Skill Gap still counts as Mastered for what comes after it
      const s = result[topic.id];
      const needed = new Set([...(i > 0 ? [track.topics[i - 1].id] : []), ...topic.requires]);
      s.lockedBy = [...needed].filter((id) => !mastered.has(id)).map((id) => `Master "${titles[id] ?? id}" first`);
      s.status = s.lockedBy.length ? 'locked' : 'current';
    });
  }
  return result;
}

function count(ids, passed = []) {
  return { passed: ids.filter((id) => passed.includes(id)).length, total: ids.length };
}

// `problems` belongs to one Topic; any Attempt makes a Problem ineligible.
export function nextFreshProblem(problems, status, attemptedIds) {
  if (status !== 'mastered') return null;
  return problems.find((p) => p.fresh === true && !attemptedIds.includes(p.id)) ?? null;
}

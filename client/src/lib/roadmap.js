// Pure rules behind the Track curriculum roadmap (unit-tested without a browser).
//   tracks  GET /api/tracks   topics carry { id, title, requires, breadth: [{problem, shape}], depth: [{id, question}], problems }
//   topics  GET /api/progress .topics  { [topicId]: { status, breadth, depth, breadthPassed, depthPassed } }

export const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'focus', label: 'Current & Skill Gaps' },
  { id: 'mastered', label: 'Mastered' },
];

const passedStatus = (status) => status === 'mastered' || status === 'skill-gap';

export function matchesFilter(filter, status) {
  if (filter === 'focus') return status === 'current' || status === 'skill-gap';
  if (filter === 'mastered') return status === 'mastered';
  return true;
}

// Current and Skill Gap Topics open by themselves; the rest wait for a click.
export const startsExpanded = (status) => status === 'current' || status === 'skill-gap';

export function findTopic(tracks, topicId) {
  for (const track of tracks) {
    const topic = track.topics.find((t) => t.id === topicId);
    if (topic) return { track, topic };
  }
  return null;
}

// Topics blocking `topic` (the previous Topic in its Track plus `requires`, which may point
// into another Track) that are not yet Mastered, mirroring src/mastery.js.
// Each: { topic, track, sameTrack }.
export function blockers(tracks, track, topic, topics) {
  const index = track.topics.findIndex((t) => t.id === topic.id);
  const ids = [...new Set([...(index > 0 ? [track.topics[index - 1].id] : []), ...(topic.requires ?? [])])];
  return ids
    .filter((id) => !passedStatus(topics[id]?.status))
    .map((id) => findTopic(tracks, id))
    .filter(Boolean)
    .map(({ track: t, topic: b }) => ({ topic: b, track: t, sameTrack: t.id === track.id }));
}

export const topicAnchor = (topicId) => `topic-${topicId}`;
export const topicPath = (trackId, topicId) => `/tracks/${trackId}#${topicAnchor(topicId)}`;

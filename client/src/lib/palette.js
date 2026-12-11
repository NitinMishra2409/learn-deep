// Pure rules behind the Command Palette (unit-tested without a browser).
//
// Inputs are the same read models as the rest of the app:
//   tracks    GET /api/tracks    [{ id, title, topics: [{ id, title, problems: [{ id, title, kind }] }] }]
//   topics    GET /api/progress  .topics  { [topicId]: { status } }
//   problems  GET /api/activity  .problems  { [problemId]: { fresh, sealed, ... } }
//
// A Problem is launchable only when /api/activity lists it (locked Topics' Problems are absent
// there) and it is not sealed by an open Fresh Attempt. Everything else is never offered.
import { topicPath } from './roadmap.js';

export const GROUPS = ['Actions', 'Problems', 'Topics', 'Tracks'];

// Subsequence match: every query character must appear in order. Returns null for no match,
// otherwise a score (higher is better) that rewards prefixes, word starts and consecutive runs.
export function fuzzyScore(query, text) {
  const q = query.toLowerCase().replace(/\s+/g, '');
  if (!q) return 0;
  const t = text.toLowerCase();
  let score = 0;
  let from = 0;
  let run = 0;
  for (const ch of q) {
    const at = t.indexOf(ch, from);
    if (at === -1) return null;
    const wordStart = at === 0 || /[^a-z0-9]/.test(t[at - 1]);
    run = at === from && from > 0 ? run + 1 : 0;
    score += 1 + (wordStart ? 6 : 0) + run * 3 - Math.min(at - from, 6) * 0.5;
    from = at + 1;
  }
  if (t.startsWith(q)) score += 20;
  else if (t.includes(q)) score += 10;
  return score - t.length * 0.05;
}

// Best score of an item across its label (full weight) and secondary text (reduced weight).
export function scoreItem(query, item) {
  const label = fuzzyScore(query, item.label);
  const rest = fuzzyScore(query, [item.hint, ...(item.keywords ?? [])].filter(Boolean).join(' '));
  if (label === null && rest === null) return null;
  return Math.max(label ?? -Infinity, rest === null ? -Infinity : rest * 0.5);
}

// Ranked results. With no query: everything in natural order, a few per group so the list stays short.
export function search(items, query, { emptyPerGroup = 6, limit = 30 } = {}) {
  if (!query.trim()) {
    const seen = {};
    return items.filter((item) => (seen[item.group] = (seen[item.group] ?? 0) + 1) <= emptyPerGroup);
  }
  return items
    .map((item, order) => ({ item, order, score: scoreItem(query, item) }))
    .filter((r) => r.score !== null)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((r) => r.item);
}

// Groups ranked results for display. Groups appear in the order of their best-ranked result
// (so with a query the best match is first on screen); with no query that is the fixed GROUPS
// order. Rank order is kept inside each group, and the flat option order is the groups walked
// in sequence, which is what the arrow keys follow.
export function groupResults(results) {
  const order = [...new Set(results.map((r) => r.group))];
  return order.map((group) => ({ group, items: results.filter((r) => r.group === group) }));
}

// Every command the palette can offer right now. `run` is a plain descriptor the component
// executes: { to } navigates, { action } is one of the global actions.
export function buildItems({ tracks, topics, problems, problemsReady, activeSession, theme }) {
  const items = [];
  const action = (id, label, run, extra = {}) => items.push({ id, group: 'Actions', label, run, ...extra });

  action('go-today', 'Go to Today', { to: '/' }, { keywords: ['home', 'launchpad'] });
  action('go-review', 'Go to Review', { to: '/review' }, { keywords: ['tutor notes', 'unreviewed'] });
  action('toggle-ask', 'Toggle Ask drawer', { action: 'toggle-ask' }, { keywords: ['ask', 'question', 'help'] });
  action('toggle-theme', theme === 'dark' ? 'Switch to Warm Paper (light theme)' : 'Switch to Warm Obsidian (dark theme)',
    { action: 'toggle-theme' }, { keywords: ['theme', 'dark', 'light', 'appearance', 'colour', 'color'] });
  if (activeSession) {
    action('finish-session', 'Finish Session', { action: 'finish-session' }, { keywords: ['stop', 'end', 'timer'] });
  } else {
    action('start-light', 'Start Light Session', { action: 'start-light' }, { keywords: ['low energy', 'short', 'depth check'] });
    for (const track of tracks) {
      action(`start-${track.id}`, `Start ${track.title} Session`, { action: 'start-session', track: track.id }, { keywords: ['begin', 'timer', '25'] });
    }
  }

  if (problemsReady) {
    for (const track of tracks) {
      for (const topic of track.topics) {
        for (const problem of topic.problems) {
          const info = problems[problem.id];
          if (!info || info.sealed) continue; // locked or sealed: never launchable
          items.push({
            id: `problem-${problem.id}`,
            group: 'Problems',
            label: problem.title,
            hint: `${topic.title} · ${track.title}`,
            badge: info.fresh ? 'Fresh' : undefined,
            keywords: [problem.kind],
            run: { to: `/problem?id=${encodeURIComponent(problem.id)}` },
          });
        }
      }
    }
  }

  for (const track of tracks) {
    for (const topic of track.topics) {
      items.push({
        id: `topic-${topic.id}`,
        group: 'Topics',
        label: topic.title,
        hint: track.title,
        badge: topics[topic.id]?.status === 'locked' ? 'Locked' : undefined,
        run: { to: topicPath(track.id, topic.id) },
      });
    }
  }
  for (const track of tracks) {
    items.push({ id: `track-${track.id}`, group: 'Tracks', label: track.title, hint: 'Track roadmap', run: { to: `/tracks/${track.id}` } });
  }
  return items;
}

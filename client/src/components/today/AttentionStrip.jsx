import { Link } from 'react-router';
import { AlertTriangle, MessageSquareText, Sparkles } from 'lucide-react';
import { Panel } from '../../ui/index.jsx';
import { findProblem } from '../../lib/launchpad.js';

// Conditional Attention Strip: Skill Gaps, available Fresh Problems on Mastered Topics and
// unread Tutor Notes. Renders nothing at all when there is nothing to show.
export function AttentionStrip({ tracks, attention }) {
  const topicOf = (trackId, topicId) => tracks.find((t) => t.id === trackId)?.topics.find((t) => t.id === topicId);
  const gaps = attention.skillGaps.map((g) => ({ ...g, topic: topicOf(g.track, g.topic), trackTitle: tracks.find((t) => t.id === g.track)?.title }))
    .filter((g) => g.topic);
  const fresh = attention.freshProblems.map((f) => ({ ...f, found: findProblem(tracks, f.problemId) })).filter((f) => f.found);
  const notes = attention.tutorNotes.map((n) => ({ ...n, found: findProblem(tracks, n.problemId) })).filter((n) => n.found);
  if (!gaps.length && !fresh.length && !notes.length) return null;

  const link = 'text-sm text-fg no-underline hover:underline';
  return (
    <section aria-label="Needs attention" className="grid gap-3 md:grid-cols-3">
      {gaps.length > 0 && (
        <Panel tone="gap" aria-label="Skill Gaps">
          <h2 className="flex items-center gap-2 text-base text-gap"><AlertTriangle aria-hidden size={15} /> Skill Gaps</h2>
          <ul className="mt-2 space-y-1">
            {gaps.map((g) => (
              <li key={g.topic.id}><Link className={link} to={`/tracks/${g.track}#topic-${g.topic.id}`}>{g.topic.title} <span className="text-fg-muted">· {g.trackTitle}</span></Link></li>
            ))}
          </ul>
        </Panel>
      )}
      {fresh.length > 0 && (
        <Panel tone="mastered" aria-label="Fresh Problems">
          <h2 className="flex items-center gap-2 text-base text-mastered"><Sparkles aria-hidden size={15} /> Fresh Problems</h2>
          <ul className="mt-2 space-y-1">
            {fresh.map((f) => (
              <li key={f.problemId}><Link className={link} to={`/problem?id=${encodeURIComponent(f.problemId)}`}>{f.found.problem.title} <span className="text-fg-muted">· {f.found.topic.title}</span></Link></li>
            ))}
          </ul>
        </Panel>
      )}
      {notes.length > 0 && (
        <Panel tone="discovery" aria-label="Tutor Notes">
          <h2 className="flex items-center gap-2 text-base text-discovery"><MessageSquareText aria-hidden size={15} /> Tutor Notes</h2>
          <ul className="mt-2 space-y-1">
            {notes.map((n) => (
              <li key={n.attemptId}><Link className={link} to={`/problem?id=${encodeURIComponent(n.problemId)}`}>{n.found.problem.title} <span className="text-fg-muted">· new notes</span></Link></li>
            ))}
          </ul>
        </Panel>
      )}
    </section>
  );
}

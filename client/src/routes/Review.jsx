import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Check, ClipboardCopy, MessageSquareText } from 'lucide-react';
import { useCrumbs } from '../components/crumbs.jsx';
import { writeClipboard } from '../components/problem/bits.jsx';
import { catalogStore, refreshReviewCount } from '../state/catalogStore.js';
import { activityStore, refreshActivity } from '../state/activityStore.js';
import { useStore } from '../lib/store.js';
import { api } from '../lib/api.js';
import { findProblem } from '../lib/launchpad.js';
import { Badge, Button, Page, PageHeader, Panel } from '../ui/index.jsx';

export const REVIEW_PROMPT = [
  'Run a Review of my Learn Deep learning history.',
  'First read docs/tutor-guide.md ("Run a Review") and GLOSSARY.md, and use their terms exactly.',
  'Then go through every Attempt in data/attempts/ that is not yet reviewed: true, and every saved Depth Check answer in data/depth-answers/.',
  'Write Tutor Notes on each Attempt, record Breadth and Depth Check passes in data/progress/, and set reviewed: true only when no essential follow-up question remains for me.',
  'Finally, prepare the next Batch if the tutor guide says one is due.',
].join('\n');

const when = (iso) => {
  try { return new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(iso)); } catch { return ''; }
};
const problemHref = (id) => `/problem?id=${encodeURIComponent(id)}`;

export default function Review() {
  useCrumbs([{ label: 'Today', to: '/' }, { label: 'Review' }]);
  const tracks = useStore(catalogStore, (s) => s.tracks);
  const activity = useStore(activityStore, (s) => s.problems);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.get('/api/review?detail=1'));
      setError(false);
    } catch (err) {
      console.error(err);
      setError(true);
    }
  }, []);
  useEffect(() => { load(); refreshActivity(); refreshReviewCount(); }, [load]);

  const notes = data?.tutorNotesItems ?? [];
  const pendingNotes = notes.filter((n) => !n.reviewed);
  const reviewedNotes = notes.filter((n) => n.reviewed);
  // Unreviewed Attempts, with context from the catalog; sealed Fresh history stays out.
  const queue = (data?.attempts ?? []).flatMap((a) => {
    const found = findProblem(tracks, a.problemId);
    if (!found || activity[a.problemId]?.sealed) return [];
    return [{ ...a, found, noted: notes.find((n) => n.attemptId === a.attemptId && n.problemId === a.problemId) }];
  });
  const depth = data?.depthAnswers ?? [];

  return (
    <Page wide>
      <PageHeader eyebrow="Review" title="Review Hub">
        What the tutor has asked of you, and what is waiting for the next Claude Code Review.
      </PageHeader>
      {error && <Panel tone="fail" role="alert">Could not load Review data. Reload to try again.</Panel>}
      {!data && !error && <p className="text-fg-muted" role="status">Loading Review…</p>}
      {data && (
        <div className="space-y-8">
          <HandoffPanel />
          <section aria-labelledby="followup-heading">
            <h2 id="followup-heading" className="mb-1">Follow-up Pending</h2>
            <p className="mb-3 text-sm text-fg-muted">Tutor Notes that still wait for your answer.</p>
            <NoteList items={pendingNotes} label="Follow-up Pending" empty="No follow-ups waiting. Nothing to answer right now." />
          </section>
          <section aria-labelledby="queue-heading">
            <h2 id="queue-heading" className="mb-1">Pending Next Review</h2>
            <p className="mb-3 text-sm text-fg-muted">Unreviewed Attempts and Depth Check answers waiting for the tutor.</p>
            <Queue queue={queue} depth={depth} />
          </section>
          <section aria-labelledby="reviewed-heading">
            <h2 id="reviewed-heading" className="mb-1">Reviewed Feedback</h2>
            <p className="mb-3 text-sm text-fg-muted">Tutor Notes you have already worked through.</p>
            <NoteList items={reviewedNotes} label="Reviewed Feedback" empty="No reviewed feedback yet." />
          </section>
        </div>
      )}
    </Page>
  );
}

function HandoffPanel() {
  const [state, setState] = useState('idle'); // idle | copied | failed
  useEffect(() => {
    if (state === 'idle') return undefined;
    const id = setTimeout(() => setState('idle'), 3000);
    return () => clearTimeout(id);
  }, [state]);
  return (
    <Panel aria-label="Claude Code handoff" className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-base">Claude Code Review</h2>
        <p className="text-sm text-fg-muted">Copy a ready-to-paste instruction that points Claude Code at the tutor guide.</p>
      </div>
      <Button variant="primary" onClick={async () => setState((await writeClipboard(REVIEW_PROMPT)) ? 'copied' : 'failed')}>
        {state === 'copied' ? <Check aria-hidden size={15} /> : <ClipboardCopy aria-hidden size={15} />} Copy Review Prompt
      </Button>
      <span role="status" className={`text-sm ${state === 'failed' ? 'text-gap' : 'text-mastered'}`}>
        {state === 'copied' ? 'Review prompt copied to clipboard' : state === 'failed' ? 'Could not copy. Select the prompt manually from docs/tutor-guide.md.' : ''}
      </span>
    </Panel>
  );
}

function Context({ track, topic, problem }) {
  return <p className="text-xs text-fg-muted">{[track, topic, problem].filter(Boolean).join(' · ')}</p>;
}

function NoteList({ items, label, empty }) {
  if (!items.length) return <p className="text-sm text-fg-muted">{empty}</p>;
  return (
    <ul aria-label={label} className="space-y-3">
      {items.map((n) => (
        <li key={`${n.problemId}/${n.attemptId}`}>
          <Panel as="article" tone={n.reviewed ? 'neutral' : 'discovery'} aria-label={`${n.problemTitle} Tutor Notes`}>
            <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base">{n.problemTitle}</h3>
                <Context track={n.trackTitle} topic={n.topicTitle} />
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={n.reviewed ? 'mastered' : 'discovery'}>{n.reviewed ? 'Reviewed' : 'Follow-up pending'}</Badge>
                <Link to={problemHref(n.problemId)} aria-label={`Open Attempt: ${n.problemTitle}`} className="rounded-md border border-line-strong px-2.5 py-1 text-sm no-underline hover:bg-raised">
                  Open Attempt
                </Link>
              </div>
            </div>
            <p className="flex gap-2 whitespace-pre-wrap break-words text-sm">
              <MessageSquareText aria-hidden size={15} className="mt-0.5 shrink-0 text-accent" />{n.tutorNotes}
            </p>
          </Panel>
        </li>
      ))}
    </ul>
  );
}

function Queue({ queue, depth }) {
  if (!queue.length && !depth.length) return <p className="text-sm text-fg-muted">Nothing is waiting for Review.</p>;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel aria-label="Unreviewed Attempts">
        <h3 className="mb-2 text-base">Unreviewed Attempts</h3>
        {queue.length === 0 ? <p className="text-sm text-fg-muted">None.</p> : (
          <ul className="space-y-2">
            {queue.map(({ problemId, attemptId, found }) => (
              <li key={`${problemId}/${attemptId}`} className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm">{found.problem.title}</p>
                  <Context track={found.track.title} topic={found.topic.title} />
                </div>
                <Link to={problemHref(problemId)} aria-label={`Open Attempt: ${found.problem.title}`} className="shrink-0 text-sm">Open Attempt</Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel aria-label="Depth Check answers">
        <h3 className="mb-2 text-base">Depth Check answers</h3>
        {depth.length === 0 ? <p className="text-sm text-fg-muted">None saved.</p> : (
          <ul className="space-y-3">
            {depth.map((d) => (
              <li key={d.id}>
                <Context track={d.trackTitle} topic={d.topicTitle} />
                <p className="text-sm font-medium">{d.question}</p>
                <p className="whitespace-pre-wrap break-words text-sm text-fg-muted">{d.answer}</p>
                {d.createdAt && <p className="text-xs text-fg-subtle">Saved {when(d.createdAt)}</p>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

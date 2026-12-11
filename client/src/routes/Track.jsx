import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useCrumbs } from '../components/crumbs.jsx';
import { TopicNode } from '../components/track/TopicNode.jsx';
import { FILTERS, blockers, matchesFilter, startsExpanded, topicAnchor } from '../lib/roadmap.js';
import { useStore } from '../lib/store.js';
import { activityStore, refreshActivity } from '../state/activityStore.js';
import { catalogStore } from '../state/catalogStore.js';
import { Page, PageHeader } from '../ui/index.jsx';

// The Track curriculum roadmap: ordered Topics along a vertical spine. `:trackId` is a Track
// folder name; `#topic-<topicId>` expands and scrolls to a Topic (used by prerequisite pills).
export default function Track() {
  const { trackId } = useParams();
  const { hash } = useLocation();
  const { tracks, loaded } = useStore(catalogStore);
  const activity = useStore(activityStore);
  const track = tracks.find((t) => t.id === trackId);
  useCrumbs([{ label: 'Today', to: '/' }, { label: track?.title ?? trackId }]);
  const [filter, setFilter] = useState('all');
  const [overrides, setOverrides] = useState({}); // topicId -> learner's expand/collapse choice

  useEffect(() => {
    refreshActivity();
    const resync = () => { if (document.visibilityState !== 'hidden') refreshActivity(); };
    document.addEventListener('visibilitychange', resync);
    return () => document.removeEventListener('visibilitychange', resync);
  }, []);

  const ready = loaded && activity.status === 'ready';
  const target = hash.startsWith('#topic-') ? hash.slice('#topic-'.length) : null;

  // Jump to a Topic named by the URL hash: show it, open it, scroll it into view.
  useEffect(() => {
    if (!ready || !track || !target) return;
    if (!track.topics.some((t) => t.id === target)) return;
    setFilter('all');
    setOverrides((o) => ({ ...o, [target]: true }));
    const frame = requestAnimationFrame(() => {
      const el = document.getElementById(topicAnchor(target));
      el?.scrollIntoView({ block: 'center' });
      el?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, track, target]);

  const counts = useMemo(() => {
    const n = track?.topics.filter((t) => activity.topics[t.id]?.status === 'mastered').length ?? 0;
    return { mastered: n, total: track?.topics.length ?? 0 };
  }, [track, activity.topics]);

  if (loaded && !track) {
    return (
      <Page>
        <PageHeader title="Track not found">There is no Track called “{trackId}”.</PageHeader>
        <Link to="/" className="underline">Back to Today</Link>
      </Page>
    );
  }

  const visible = track?.topics.filter((t) => matchesFilter(filter, activity.topics[t.id]?.status)) ?? [];
  return (
    <Page>
      <PageHeader eyebrow="Track" title={track?.title ?? '…'}>
        {track && ready ? `${counts.mastered} of ${counts.total} Topics Mastered.` : undefined}
      </PageHeader>
      {activity.status === 'error' && <p role="alert" className="text-gap">Could not load your learning activity. Is the server running?</p>}
      {!ready && activity.status !== 'error' && <p role="status" className="text-fg-muted">Loading the roadmap…</p>}
      {ready && track && (
        <>
          <div role="group" aria-label="Filter Topics" className="mb-6 flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${filter === f.id ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong text-fg-muted hover:bg-raised hover:text-fg'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {track.topics.length === 0 && <p className="text-fg-muted">No Topics yet.</p>}
          {track.topics.length > 0 && visible.length === 0 && <p className="text-fg-muted">No Topics match this filter.</p>}
          <ol aria-label="Topics" className="relative ml-3">
            {visible.map((topic, i) => {
              const status = activity.topics[topic.id]?.status ?? 'locked';
              const open = overrides[topic.id] ?? startsExpanded(status);
              return (
                <TopicNode
                  key={topic.id}
                  topic={topic}
                  progress={activity.topics[topic.id]}
                  activity={activity}
                  blockers={status === 'locked' ? blockers(tracks, track, topic, activity.topics) : []}
                  trackId={track.id}
                  open={open}
                  last={i === visible.length - 1}
                  onToggle={() => setOverrides((o) => ({ ...o, [topic.id]: !open }))}
                />
              );
            })}
          </ol>
        </>
      )}
    </Page>
  );
}

import { AlertTriangle, Check, CircleDot, Lock, ChevronDown, ChevronRight, Sparkles, StickyNote, Circle } from 'lucide-react';
import { Link } from 'react-router';
import { topicAnchor, topicPath } from '../../lib/roadmap.js';
import { Badge } from '../../ui/index.jsx';

const STATUS = {
  mastered: { label: 'Mastered', tone: 'mastered', Icon: Check, node: 'border-mastered bg-mastered-soft text-mastered' },
  'skill-gap': { label: 'Skill Gap', tone: 'gap', Icon: AlertTriangle, node: 'border-gap bg-gap-soft text-gap' },
  current: { label: 'Current', tone: 'accent', Icon: CircleDot, node: 'border-accent bg-surface text-accent' },
  locked: { label: 'Locked', tone: 'neutral', Icon: Lock, node: 'border-line-strong bg-surface text-fg-subtle' },
};

// One Topic on the roadmap spine. `progress` is the /api/progress entry, `activity` the
// activityStore state (per-Problem badges and Fresh Problem availability).
export function TopicNode({ topic, progress, activity, blockers, trackId, open, last, onToggle }) {
  const status = progress?.status ?? 'locked';
  const { label, tone, Icon, node } = STATUS[status];
  const locked = status === 'locked';
  const fresh = activity.attention.freshProblems.some((f) => f.topic === topic.id);
  const panelId = `${topicAnchor(topic.id)}-panel`;
  return (
    <li className="relative pb-6 pl-10">
      {!last && <span aria-hidden className="absolute bottom-0 left-[13px] top-7 w-px bg-line-strong" />}
      <span aria-hidden className={`absolute left-0 top-1 flex h-7 w-7 items-center justify-center rounded-full border-2 ${node}`}><Icon size={14} /></span>
      <section id={topicAnchor(topic.id)} tabIndex={-1} aria-label={`${topic.title}, ${label}`} className="scroll-mt-20 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <h2 className={`text-lg ${locked ? 'text-fg-muted' : ''}`}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={onToggle}
            className="flex w-full cursor-pointer items-center gap-2 rounded-md py-1 text-left hover:text-accent"
          >
            {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
            <span>{topic.title}</span>
          </button>
        </h2>
        <div className="mt-1 flex flex-wrap items-center gap-2 pl-6">
          <Badge tone={tone}>{label}</Badge>
          {!locked && progress && (
            <span className="tnum text-xs text-fg-muted">
              Breadth Check {progress.breadth.passed}/{progress.breadth.total} · Depth Check {progress.depth.passed}/{progress.depth.total}
            </span>
          )}
          {fresh && <Badge tone="discovery"><Sparkles size={12} aria-hidden />Fresh Problem available</Badge>}
        </div>
        {locked && blockers.length > 0 && (
          <ul aria-label="Prerequisites" className="mt-2 flex flex-wrap gap-2 pl-6">
            {blockers.map((b) => (
              <li key={b.topic.id}>
                <Link
                  to={topicPath(b.track.id, b.topic.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-line-strong px-2.5 py-0.5 text-xs text-fg no-underline hover:border-accent hover:text-accent"
                >
                  <Lock size={11} aria-hidden />
                  Master {b.topic.title}{b.sameTrack ? '' : ` (${b.track.title})`} first
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div id={panelId} hidden={!open} className="mt-3 space-y-4 pl-6">
          {open && (locked ? <LockedProblems topic={topic} /> : <Unlocked topic={topic} progress={progress} activity={activity} />)}
        </div>
      </section>
    </li>
  );
}

function LockedProblems({ topic }) {
  if (topic.problems.length === 0) return <p className="text-sm text-fg-subtle">No Problems yet.</p>;
  return (
    <ul aria-label="Problems" className="space-y-1.5">
      {topic.problems.map((p) => (
        <li key={p.id} aria-disabled="true" className="flex items-center gap-2 rounded-md border border-line/60 px-3 py-2 text-sm text-fg-subtle opacity-70">
          <Lock size={13} aria-hidden />
          <span className="flex-1">{p.title}</span>
          <KindBadge kind={p.kind} />
          {p.batch && <Badge>Batch {p.batch}</Badge>}
        </li>
      ))}
    </ul>
  );
}

function Unlocked({ topic, progress, activity }) {
  const passedBreadth = new Set(progress?.breadthPassed ?? []);
  const passedDepth = new Set(progress?.depthPassed ?? []);
  return (
    <>
      <div>
        <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-fg-subtle">Breadth Check</h3>
        {topic.breadth.length === 0 ? <p className="text-sm text-fg-subtle">No shapes defined yet.</p> : (
          <ul aria-label="Breadth Check shapes" className="flex flex-wrap gap-2">
            {topic.breadth.map((b) => {
              const done = passedBreadth.has(b.problem);
              return (
                <li key={b.problem} aria-label={`${b.shape}, ${done ? 'passed' : 'pending'}`} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs ${done ? 'border-mastered/50 bg-mastered-soft text-mastered' : 'border-line-strong text-fg-muted'}`}>
                  {done ? <Check size={12} aria-hidden /> : <Circle size={12} aria-hidden />}
                  {b.shape}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div>
        <h3 className="tnum mb-1.5 text-xs font-medium uppercase tracking-wide text-fg-subtle">
          Depth Check · {progress?.depth.passed ?? 0} of {topic.depth.length} passed
        </h3>
        {topic.depth.length === 0 ? <p className="text-sm text-fg-subtle">No why-questions yet.</p> : (
          <ul aria-label="Depth Check questions" className="space-y-1">
            {topic.depth.map((d) => {
              const done = passedDepth.has(d.id);
              return (
                <li key={d.id} aria-label={`${d.question} (${done ? 'passed' : 'pending'})`} className="flex items-start gap-2 text-sm text-fg-muted">
                  {done ? <Check size={14} className="mt-0.5 shrink-0 text-mastered" aria-hidden /> : <Circle size={14} className="mt-0.5 shrink-0 text-fg-subtle" aria-hidden />}
                  <span>{d.question}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div>
        <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-fg-subtle">Problems</h3>
        {topic.problems.length === 0 ? <p className="text-sm text-fg-subtle">No Problems yet.</p> : (
          <ul aria-label="Problems" className="space-y-1.5">
            {topic.problems.map((p) => <ProblemRow key={p.id} problem={p} stats={activity.problems[p.id]} />)}
          </ul>
        )}
      </div>
    </>
  );
}

function KindBadge({ kind }) {
  return <Badge aria-label={`Kind: ${kind}`}>{kind}</Badge>;
}

function ProblemRow({ problem, stats }) {
  const sealed = stats?.sealed;
  const badges = (
    <>
      <KindBadge kind={problem.kind} />
      {problem.batch && <Badge>Batch {problem.batch}</Badge>}
      {stats?.fresh && <Badge tone="discovery">Fresh</Badge>}
      {stats?.openAttemptId && <Badge tone="discovery"><CircleDot size={12} aria-hidden />Open Attempt</Badge>}
      {stats && !sealed && stats.attemptCount > 0 && <Badge>{stats.attemptCount} {stats.attemptCount === 1 ? 'Attempt' : 'Attempts'}</Badge>}
      {stats && !sealed && stats.wrongPathCount > 0 && <Badge tone="discovery">{stats.wrongPathCount} {stats.wrongPathCount === 1 ? 'Wrong Path' : 'Wrong Paths'}</Badge>}
      {stats?.hasTutorNotes && <Badge tone="accent"><StickyNote size={12} aria-hidden />Tutor Notes</Badge>}
    </>
  );
  if (sealed) {
    return (
      <li aria-disabled="true" className="flex flex-wrap items-center gap-2 rounded-md border border-line/60 px-3 py-2 text-sm text-fg-subtle opacity-70">
        <Lock size={13} aria-hidden />
        <span className="flex-1">{problem.title}</span>
        {badges}
        <span className="w-full text-xs">Sealed while a Fresh Problem is open on this Topic.</span>
      </li>
    );
  }
  return (
    <li>
      <Link to={`/problem?id=${encodeURIComponent(problem.id)}`} className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm text-fg no-underline hover:border-accent">
        <span className="flex-1">{problem.title}</span>
        {badges}
      </Link>
    </li>
  );
}

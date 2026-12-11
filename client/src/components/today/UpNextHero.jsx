import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, Play } from 'lucide-react';
import { Badge, Button, Panel } from '../../ui/index.jsx';
import { openTarget, upNext } from '../../lib/launchpad.js';
import { sessionStore, startSession } from '../../state/sessionStore.js';
import { useStore } from '../../lib/store.js';

// Smart "Up Next" Hero: one decisive card. The priority rules live in lib/launchpad.js
// (open Attempt, then Skill Gap, then the weight-suggested Track's next Problem); the
// selector lets the learner override the Track before starting.
export function UpNextHero({ tracks, topics, activity }) {
  const navigate = useNavigate();
  const suggested = useStore(sessionStore, (s) => s.suggested);
  const activeSession = useStore(sessionStore, (s) => s.activeSession);
  const [override, setOverride] = useState(null);
  const [busy, setBusy] = useState(false);
  const step = upNext({ tracks, topics, activity, suggested, override });

  if (step.mode === 'idle') {
    return (
      <Panel aria-labelledby="up-next-title">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-fg-subtle">Up Next</p>
        <h2 id="up-next-title" className="mt-1">No Tracks yet</h2>
        <p className="mt-2 text-fg-muted">Add a Track under content/ and it appears here.</p>
      </Panel>
    );
  }

  const { track, topic, problem } = step;
  const target = openTarget(step);
  const copy = {
    resume: () => ({ eyebrow: 'Up Next · Resume your Attempt', title: `Resume: ${problem.title}`, detail: `Open Attempt in ${topic.title} · ${track.title}` }),
    repair: () => ({
      eyebrow: 'Up Next · Repair a Skill Gap', title: `Repair: ${topic.title}`,
      detail: problem ? `You failed a Fresh Problem here. Next: ${problem.title}.` : `You failed a Fresh Problem here. Open the ${track.title} Track to plan the repair.`,
    }),
    start: () => ({
      eyebrow: 'Up Next · 25-minute Session',
      title: problem ? problem.title : (topic ? (topic.problems.length ? `Every ${topic.title} Problem has an Attempt` : `No Problems in ${topic.title} yet`) : `Nothing unlocked in ${track.title}`),
      detail: topic ? `Current Topic: ${topic.title} · ${track.title}` : `Open the ${track.title} Track to see what unlocks it.`,
    }),
  }[step.mode]();

  async function begin() {
    setBusy(true);
    try {
      await startSession(track.id, 'full');
      // Only open the Problem if a Session is now running (it may have been refused).
      if (sessionStore.getState().activeSession) navigate(target);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel aria-labelledby="up-next-title" className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-accent">{copy.eyebrow}</p>
        {suggested[0] === track.id && step.mode !== 'resume' && <Badge tone="neutral">Suggested for today</Badge>}
        {step.mode === 'repair' && <Badge tone="gap">Skill Gap</Badge>}
      </div>
      <div>
        <h2 id="up-next-title" className="text-2xl">{copy.title}</h2>
        <p className="mt-1 text-fg-muted">{copy.detail}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {step.mode === 'resume' || activeSession ? (
          <Link
            to={target}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-transparent bg-accent px-3.5 text-sm font-medium text-accent-fg no-underline hover:brightness-110"
          >
            {step.mode === 'resume' ? 'Resume Attempt' : `Continue: ${problem?.title ?? track.title}`} <ArrowRight aria-hidden size={15} />
          </Link>
        ) : (
          <Button variant="primary" disabled={busy} onClick={begin}>
            <Play aria-hidden size={14} /> Begin {track.title} Session
          </Button>
        )}
        <label className="flex flex-col gap-1 text-xs text-fg-subtle">
          Study focus
          <select
            aria-label="Study focus"
            value={track.id}
            onChange={(event) => setOverride(event.target.value)}
            className="h-9 rounded-md border border-line-strong bg-raised px-2 text-sm text-fg"
          >
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>{t.title}{suggested[0] === t.id ? ' (suggested)' : ''}</option>
            ))}
          </select>
        </label>
      </div>
    </Panel>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Lock, LockOpen, TriangleAlert } from 'lucide-react';
import { Badge, Button, Panel } from '../../../ui/index.jsx';
import { api } from '../../../lib/api.js';
import { closeAttempt, flushSaves, useProblemContext } from '../../../state/problemStore.js';
import { formatDate } from '../bits.jsx';

// Fresh Problem retention check (ticket #41). Rendered at the bottom of the Attempt panel;
// renders nothing for ordinary Problems.
//  - open Fresh Attempt: Topic history is sealed; a deliberate, permanent 2-choice close.
//  - closed Fresh Attempt (also when revisiting): read-only outcome + Topic Wrong Path Vault.
export default function FreshSlot() {
  const { fresh, attempt, pastAttempts, problemId } = useProblemContext();
  if (!fresh) return null;
  const closed = pastAttempts[0];
  return (
    <Panel className="mt-6 space-y-3" aria-label="Fresh Problem">
      {attempt ? <SealedClose attempt={attempt} /> : closed ? <ClosedSummary closed={closed} problemId={problemId} /> : (
        <p className="text-sm text-fg-muted">
          This is a Fresh Problem: a one-time retention check. Once you start, your Topic history stays sealed until you close the Attempt.
        </p>
      )}
    </Panel>
  );
}

const CHOICES = {
  passed: { label: 'Passed', confirm: 'Close as Passed', consequence: 'The Topic stays Mastered.' },
  failed: { label: 'Failed → Flag Skill Gap', confirm: 'Close as Failed and flag a Skill Gap', consequence: 'A Skill Gap is flagged on this Topic.' },
};

function SealedClose({ attempt }) {
  const [choice, setChoice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const confirmRef = useRef(null);
  useEffect(() => { if (choice) confirmRef.current?.focus(); }, [choice]);

  const close = async () => {
    setBusy(true);
    setError(null);
    await flushSaves();
    const ok = await closeAttempt(attempt.id, { outcome: choice });
    if (!ok) setError('Could not close the Fresh Attempt. Check the save status above and try again.');
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <Lock aria-hidden size={16} className="mt-0.5 shrink-0 text-accent" />
        <p className="text-sm text-fg-muted">
          Earlier Attempts and Wrong Paths on this Topic stay locked until this Fresh Attempt is closed, so this is an honest retention check.
        </p>
      </div>
      <div role="group" aria-labelledby="fresh-close-heading" className="space-y-3 border-t border-line pt-3">
        <h3 id="fresh-close-heading" className="text-base">Close this Fresh Attempt</h3>
        <p className="text-sm text-fg-muted">Choose how it went. There is no Finish button: closing is a deliberate, permanent choice.</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(CHOICES).map(([key, c]) => (
            <Button key={key} variant={choice === key ? 'primary' : 'outline'} aria-pressed={choice === key} onClick={() => setChoice(key)}>
              {c.label}
            </Button>
          ))}
        </div>
        {choice && (
          <Panel tone="gap" role="alertdialog" aria-labelledby="fresh-confirm-heading" aria-describedby="fresh-confirm-body" className="space-y-2 text-sm">
            <p id="fresh-confirm-heading" className="flex items-center gap-2 font-medium">
              <TriangleAlert aria-hidden size={16} /> Close permanently as {choice === 'passed' ? 'Passed' : 'Failed'}?
            </p>
            <p id="fresh-confirm-body">
              This cannot be undone. A closed Fresh Attempt can never be reopened, edited or re-attempted. {CHOICES[choice].consequence}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button ref={confirmRef} variant="primary" disabled={busy} onClick={close}>{CHOICES[choice].confirm}</Button>
              <Button disabled={busy} onClick={() => setChoice(null)}>Go back</Button>
            </div>
          </Panel>
        )}
        {error && <p className="text-sm text-fail" role="alert">{error}</p>}
      </div>
    </div>
  );
}

function ClosedSummary({ closed, problemId }) {
  const outcome = closed.outcome;
  return (
    <div className="space-y-4">
      <section aria-label="Fresh Problem outcome" className="space-y-1 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base">Fresh Attempt closed</h3>
          <Badge tone={outcome === 'passed' ? 'mastered' : 'gap'}>{outcome === 'passed' ? 'Outcome: passed' : outcome === 'failed' ? 'Outcome: failed' : 'Outcome not recorded'}</Badge>
        </div>
        <p className="text-fg-muted">
          Closed {formatDate(closed.closedAt ?? closed.updatedAt)}. This result is permanent
          {outcome === 'failed' ? '; a Skill Gap is flagged on this Topic' : ''}, and this Fresh Problem cannot be attempted again.
        </p>
        {closed.firstIdea?.trim() && <p className="whitespace-pre-wrap break-words"><span className="text-fg-muted">Your First Idea: </span>{closed.firstIdea}</p>}
        {closed.workingApproach?.trim() && <p className="whitespace-pre-wrap break-words"><span className="text-fg-muted">Your approach: </span>{closed.workingApproach}</p>}
      </section>
      <Vault problemId={problemId} attemptId={closed.id} />
    </div>
  );
}

function Vault({ problemId, attemptId }) {
  const [wrongPaths, setWrongPaths] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    setWrongPaths(null);
    setError(null);
    api.get(`/api/problems/${encodeURIComponent(problemId)}/attempts/${encodeURIComponent(attemptId)}/wrong-paths`)
      .then((r) => setWrongPaths(r.wrongPaths), (err) => setError(err.message));
  }, [problemId, attemptId]);
  return (
    <section aria-labelledby="vault-heading" className="space-y-2 border-t border-line pt-3 text-sm">
      <h3 id="vault-heading" className="flex items-center gap-2 text-base">
        <LockOpen aria-hidden size={16} className="text-discovery" /> Topic Wrong Path Vault
      </h3>
      <p className="text-fg-muted">Wrong Paths from earlier Problems on this Topic, unlocked now. Read them and notice what you did or did not repeat.</p>
      {error && <p className="text-fail" role="alert">{error}</p>}
      {wrongPaths?.length === 0 && <p className="text-fg-muted">No earlier Wrong Paths were recorded on this Topic.</p>}
      {wrongPaths?.length > 0 && (
        <ul aria-label="Topic Wrong Paths" className="space-y-2 pl-0">
          {wrongPaths.map((w, i) => (
            <li key={`${w.attemptId}-${i}`} className="list-none rounded-md border border-discovery/40 bg-discovery-soft p-2">
              <p className="text-xs text-fg-muted">From {w.problemId}</p>
              <p className="whitespace-pre-wrap break-words">{w.description}</p>
              <p className="whitespace-pre-wrap break-words text-fg-muted">Why it fails: {w.whyItFails}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

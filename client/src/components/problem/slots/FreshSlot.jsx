import { useEffect, useState } from 'react';
import { Badge, Button, Panel } from '../../../ui/index.jsx';
import { api } from '../../../lib/api.js';
import { closeAttempt, useProblemContext } from '../../../state/problemStore.js';
import { cx, fieldClass } from '../bits.jsx';

// EXTENSION SLOT for ticket #41 (Fresh Problem sealed mode + Topic Wrong Path Vault).
// Rendered at the bottom of the Attempt panel; it renders nothing for ordinary Problems.
// Replace this file's body (keep the default export and the zero props): read everything from
// useProblemContext() (`fresh`, `attempt` = open Fresh Attempt, `pastAttempts`).
//
// Current behaviour (parity with the legacy page): while a Fresh Attempt is open, a permanent
// "Finish Fresh Attempt" with an explicit Passed / Failed outcome (server: PATCH status closed +
// outcome; Failed records a Skill Gap); once closed, the Topic's old Wrong Paths are listed
// (GET .../attempts/:id/wrong-paths).
export default function FreshSlot() {
  const { fresh, attempt, pastAttempts, problemId } = useProblemContext();
  if (!fresh) return null;
  return (
    <Panel className="mt-6 space-y-3" aria-label="Fresh Problem">
      <div className="flex items-center gap-2">
        <h3 className="text-base">Fresh Problem</h3>
        <Badge tone="accent">Fresh Problem</Badge>
      </div>
      {attempt ? <FinishFresh attempt={attempt} /> : <Vault problemId={problemId} closed={pastAttempts[0]} />}
    </Panel>
  );
}

function FinishFresh({ attempt }) {
  const [outcome, setOutcome] = useState('');
  const [message, setMessage] = useState('Old Wrong Paths unlock after closing this Attempt.');
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2">
      <p role="status" className="text-sm text-fg-muted">{message}</p>
      <label htmlFor="fresh-outcome" className="block text-sm">Outcome</label>
      <select id="fresh-outcome" className={cx(fieldClass, 'max-w-xs')} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
        <option value="">Choose outcome</option>
        <option value="passed">Passed</option>
        <option value="failed">Failed</option>
      </select>
      <div>
        <Button
          disabled={busy}
          onClick={async () => {
            if (!outcome) { setMessage('Choose passed or failed.'); return; }
            setBusy(true);
            const ok = await closeAttempt(attempt.id, { outcome });
            if (!ok) setMessage('Could not finish. Check the save status above and try again.');
            setBusy(false);
          }}
        >
          Finish Fresh Attempt
        </Button>
      </div>
    </div>
  );
}

function Vault({ problemId, closed }) {
  const [wrongPaths, setWrongPaths] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!closed) return;
    api.get(`/api/problems/${encodeURIComponent(problemId)}/attempts/${encodeURIComponent(closed.id)}/wrong-paths`)
      .then((r) => setWrongPaths(r.wrongPaths), (err) => setError(err.message));
  }, [problemId, closed?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!closed) return <p className="text-sm text-fg-muted">Start an Attempt to work on this Fresh Problem.</p>;
  return (
    <div className="space-y-2 text-sm">
      <p role="status">Attempt closed: {closed.outcome ?? 'outcome not recorded'}.</p>
      <h4 className="font-medium">Old Wrong Paths</h4>
      {error && <p className="text-fail" role="alert">{error}</p>}
      {wrongPaths?.length === 0 && <p className="text-fg-muted">No old Wrong Paths on this Topic.</p>}
      <ul className="space-y-2 pl-0">
        {wrongPaths?.map((w, i) => (
          <li key={i} className="list-none rounded-md border border-discovery/40 bg-discovery-soft p-2">
            <p className="text-xs text-fg-muted">{w.problemId}</p>
            <p className="whitespace-pre-wrap break-words">{w.description}</p>
            <p className="whitespace-pre-wrap break-words text-fg-muted">Why it fails: {w.whyItFails}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

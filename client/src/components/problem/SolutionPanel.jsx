import { useState } from 'react';
import { Check, Circle, Lock, LockOpen } from 'lucide-react';
import { Button, Panel } from '../../ui/index.jsx';
import { api } from '../../lib/api.js';
import { flushSaves, useProblemContext } from '../../state/problemStore.js';
import { Editorial } from './Editorial.jsx';
import { SectionHeading, cx } from './bits.jsx';

// Reference Solution with a visible unlock checklist. The checklist is derived from the
// learner's Attempts (lib/gate.js, same rule as src/solution.js); revealing always goes through
// GET /api/problems/:id/solution, so the server stays the authority.
export function SolutionPanel() {
  const { gate, problemId } = useProblemContext();
  const [solution, setSolution] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const reveal = async () => {
    setBusy(true);
    setError(null);
    await flushSaves(); // typing not yet saved counts
    try {
      setSolution((await api.get(`/api/problems/${encodeURIComponent(problemId)}/solution`)).solution);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="solution-heading" className="min-w-0">
      <SectionHeading
        id="solution-heading"
        aside={gate.unlocked
          ? <span className="inline-flex items-center gap-1 text-xs text-mastered"><LockOpen aria-hidden size={14} />Unlocked</span>
          : <span className="inline-flex items-center gap-1 text-xs text-fg-muted"><Lock aria-hidden size={14} />Locked</span>}
      >
        Reference Solution
      </SectionHeading>

      <Panel className="mb-3">
        <p className="mb-2 text-sm text-fg-muted">
          {gate.unlocked ? 'You have done the thinking. The Reference Solution is available.' : 'The Reference Solution unlocks once you have written:'}
        </p>
        <ul className="space-y-1.5 pl-0" aria-label="Unlock checklist">
          {gate.items.map((item) => (
            <li key={item.id} className="flex list-none items-center gap-2 text-sm">
              {item.done
                ? <Check aria-hidden size={16} className="text-mastered" />
                : <Circle aria-hidden size={16} className="text-fg-subtle" />}
              <span className={cx(item.done ? 'text-fg' : 'text-fg-muted')}>{item.label}</span>
              <span className="sr-only">{item.done ? '(done)' : '(still needed)'}</span>
            </li>
          ))}
        </ul>
        {gate.solvedByTutor && <p className="mt-2 text-xs text-fg-subtle">Your tutor marked this Problem solved.</p>}
      </Panel>

      {solution === null ? (
        <Button variant={gate.unlocked ? 'primary' : 'outline'} disabled={!gate.unlocked || busy} onClick={reveal}>
          Show Reference Solution
        </Button>
      ) : (
        <div aria-label="Reference Solution text" role="region"><Editorial text={solution} /></div>
      )}
      {error && <p className="mt-2 text-sm text-fail" role="alert">{error}</p>}
    </section>
  );
}

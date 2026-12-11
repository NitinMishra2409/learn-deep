import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button, Panel } from '../../ui/index.jsx';
import {
  addAlternative, addWrongPath, closeAttempt, deleteAlternativeAt, deleteWrongPathAt, editAlternativeAt,
  editWrongPathAt, flushSaves, problemStore, setTextField, startAttempt, useProblemContext,
} from '../../state/problemStore.js';
import { useStore } from '../../lib/store.js';
import { fieldLabels, wrongPathLabels } from '../../lib/wrongPathLabels.js';
import { AddAlternativeForm, AddWrongPathForm, AlternativeCard, WrongPathCard } from './cards.jsx';
import { SaveStatus, SectionHeading, cx, fieldClass } from './bits.jsx';
import { TutorNotes } from './HistoryPanel.jsx';
import FreshSlot from './slots/FreshSlot.jsx';

// The Attempt Notebook: First Idea -> Wrong Paths -> Working approach -> Alternative Solutions.
// Everything autosaves (see lib/attemptSaver.js); the header shows the live save state.
export function AttemptPanel() {
  const ctx = useProblemContext();
  const { attempt, kind, fresh, attemptsError } = ctx;
  return (
    <section aria-labelledby="attempt-heading" className="min-w-0">
      <SectionHeading id="attempt-heading" aside={<SaveStatus />}>Your Attempt</SectionHeading>
      {attemptsError && <Panel tone="gap" className="mb-3 text-sm" role="alert">{attemptsError}</Panel>}
      {attempt ? <Notebook attempt={attempt} kind={kind} fresh={fresh} /> : <NoOpenAttempt ctx={ctx} />}
      <FreshSlot />
    </section>
  );
}

function NoOpenAttempt({ ctx }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  if (ctx.fresh && ctx.pastAttempts.length) {
    return <p className="text-sm text-fg-muted">This Fresh Problem has already been attempted.</p>;
  }
  if (ctx.attemptsError) return null;
  return (
    <Panel className="space-y-3">
      <p className="text-sm text-fg-muted">
        Start an Attempt to record your First Idea, your Wrong Paths and a working approach. Think before you code.
      </p>
      <Button
        variant="primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try { await startAttempt(); } catch (err) { setError(err.message); } finally { setBusy(false); }
        }}
      >
        Start Attempt
      </Button>
      {error && <p className="text-sm text-fail" role="alert">{error}</p>}
    </Panel>
  );
}

function Notebook({ attempt, kind, fresh }) {
  const labels = wrongPathLabels(kind);
  const fields = fieldLabels(kind);
  const id = useId();
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState(null);
  const firstIdeaRef = useRef(null);
  const focusRequest = useStore(problemStore, (s) => s.firstIdeaFocus);

  // Code Problems: a fresh, empty First Idea gets the focus (unless a captured runner failure
  // is already waiting on its "Why it fails" field).
  useEffect(() => {
    const { wrongPathDraft } = problemStore.getState();
    if (kind === 'code' && !attempt.firstIdea?.trim() && !wrongPathDraft) firstIdeaRef.current?.focus({ preventScroll: true });
  }, [attempt.id, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  // The "First Idea First" soft gate asks for the same thing explicitly.
  useEffect(() => {
    if (focusRequest > 0) firstIdeaRef.current?.focus();
  }, [focusRequest]);

  return (
    <div className="space-y-6">
      {attempt.tutorNotes?.trim() && <TutorNotes attempt={attempt} />}

      <div>
        <label htmlFor={`${id}-first`} className="mb-1 block text-sm font-medium">{fields.firstIdea}</label>
        <p id={`${id}-first-hint`} className="mb-1.5 text-xs text-fg-subtle">{fields.firstIdeaHint}</p>
        <textarea
          id={`${id}-first`}
          ref={firstIdeaRef}
          aria-describedby={`${id}-first-hint`}
          className={cx(fieldClass, 'min-h-28 resize-y')}
          value={attempt.firstIdea ?? ''}
          onChange={(e) => setTextField(attempt.id, 'firstIdea', e.target.value)}
        />
      </div>

      <div>
        <h3 className="mb-2 flex items-center gap-2 text-base">
          Wrong Paths <span className="tnum text-sm font-normal text-fg-subtle">{attempt.wrongPaths.length}</span>
        </h3>
        <p className="mb-2 text-xs text-fg-subtle">Wrong Paths are the main learning output. Record what you tried and why it fails.</p>
        {attempt.wrongPaths.length > 0 && (
          <ul className="mb-3 space-y-2 pl-0" aria-label="Wrong Paths">
            {attempt.wrongPaths.map((w, i) => (
              <WrongPathCard
                key={i}
                wrongPath={w}
                index={i}
                labels={labels}
                mode="full"
                onEdit={(changes) => editWrongPathAt(attempt.id, i, changes)}
                onDelete={() => deleteWrongPathAt(attempt.id, i)}
              />
            ))}
          </ul>
        )}
        <AddWrongPathForm labels={labels} onAdd={(wp) => addWrongPath(attempt.id, wp)} />
      </div>

      <div>
        <label htmlFor={`${id}-working`} className="mb-1.5 block text-sm font-medium">{fields.workingApproach}</label>
        <textarea
          id={`${id}-working`}
          className={cx(fieldClass, 'min-h-28 resize-y')}
          value={attempt.workingApproach ?? ''}
          onChange={(e) => setTextField(attempt.id, 'workingApproach', e.target.value)}
        />
      </div>

      <div>
        <h3 className="mb-2 flex items-center gap-2 text-base">
          Alternative Solutions <span className="tnum text-sm font-normal text-fg-subtle">{attempt.alternativeSolutions.length}</span>
        </h3>
        {attempt.alternativeSolutions.length > 0 && (
          <ul className="mb-3 space-y-2 pl-0" aria-label="Alternative Solutions">
            {attempt.alternativeSolutions.map((s, i) => (
              <AlternativeCard
                key={i}
                solution={s}
                index={i}
                editable
                onEdit={(text) => editAlternativeAt(attempt.id, i, text)}
                onDelete={() => deleteAlternativeAt(attempt.id, i)}
              />
            ))}
          </ul>
        )}
        <AddAlternativeForm onAdd={(text) => addAlternative(attempt.id, text)} />
      </div>

      {!fresh && (
        <div className="border-t border-line pt-4">
          <Button
            disabled={finishing}
            onClick={async () => {
              setFinishing(true);
              setFinishError(null);
              await flushSaves();
              const ok = await closeAttempt(attempt.id);
              if (!ok) setFinishError('Could not finish the Attempt. Check the save status above and try again.');
              setFinishing(false);
            }}
          >
            Finish Attempt
          </Button>
          {finishError && <p className="mt-2 text-sm text-fail" role="alert">{finishError}</p>}
        </div>
      )}
    </div>
  );
}

// Light Session Wrong-Path Mode (`/problem?id=..&lightAttempt=..`): add one Wrong Path to an
// older Attempt and nothing else.
export function LightWrongPath() {
  const { attempts, kind, lightAttemptId, problem } = useProblemContext();
  const attempt = attempts.find((a) => a.id === lightAttemptId);
  const labels = wrongPathLabels(kind);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  return (
    <section aria-labelledby="light-heading" className="min-w-0">
      <SectionHeading id="light-heading" aside={<SaveStatus />}>Light Session: one Wrong Path</SectionHeading>
      <p className="mb-3 text-sm text-fg-muted">Add one Wrong Path to your earlier Attempt on this Problem, and say why it fails. That is enough for today.</p>
      {!attempt ? (
        <Panel tone="gap" role="alert" className="text-sm">The earlier Attempt no longer exists.</Panel>
      ) : (
        <div className="space-y-4">
          <Panel className="space-y-2 text-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-fg-subtle">Earlier Attempt</p>
            {attempt.firstIdea?.trim() && <p className="whitespace-pre-wrap break-words"><span className="text-fg-muted">First Idea: </span>{attempt.firstIdea}</p>}
            {attempt.wrongPaths.length > 0 && (
              <ul className="space-y-2 pl-0" aria-label="Existing Wrong Paths">
                {attempt.wrongPaths.map((w, i) => <WrongPathCard key={i} wrongPath={w} index={i} labels={labels} mode="readonly" />)}
              </ul>
            )}
          </Panel>
          {attempt.tutorNotes?.trim() && <TutorNotes attempt={attempt} />}
          {saved ? (
            <Panel tone="mastered" role="status" className="space-y-2 text-sm">
              <p>Wrong Path saved. Your Light Session is enough for today.</p>
              <p><Link to="/" className="underline">Back to Today</Link></p>
            </Panel>
          ) : (
            <AddWrongPathForm
              labels={labels}
              withDraft={false}
              title={`Light Session Wrong Path for ${problem?.title ?? 'this Problem'}`}
              submitLabel="Save Wrong Path"
              onAdd={async (wp) => {
                setError(null);
                const ok = await addWrongPath(attempt.id, wp);
                if (ok) setSaved(true);
                else setError('Could not save that Wrong Path. Check the save status and try again.');
              }}
            />
          )}
          {error && <p className="text-sm text-fail" role="alert">{error}</p>}
        </div>
      )}
    </section>
  );
}

import { MessageSquareQuote } from 'lucide-react';
import { Badge, Panel } from '../../ui/index.jsx';
import { addWrongPath, editWrongPathAt, useProblemContext } from '../../state/problemStore.js';
import { wrongPathLabels } from '../../lib/wrongPathLabels.js';
import { AddWrongPathForm, AlternativeCard, WrongPathCard } from './cards.jsx';
import { SectionHeading, formatDate } from './bits.jsx';
import { RepoLink, attemptPhotoUrl } from './tools/shared.jsx';

// Tutor Notes: what the tutor wrote on an Attempt during Review (questions and feedback).
export function TutorNotes({ attempt }) {
  const pending = attempt.reviewed !== true;
  return (
    <Panel as="aside" role="note" aria-label="Tutor Notes" className="border-l-4 border-l-accent p-3">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <MessageSquareQuote aria-hidden size={15} className="text-accent" />
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-accent">Tutor Notes</p>
        <Badge tone={pending ? 'accent' : 'neutral'}>{pending ? 'Follow-up pending' : 'Reviewed'}</Badge>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">{attempt.tutorNotes}</p>
    </Panel>
  );
}

// Past Attempts: collapsible, newest first. Attempts whose Tutor Notes still wait for the learner
// start open. Closed non-Fresh Attempts accept follow-ups only: a fuller "why it fails" on an
// existing Wrong Path, or appended Wrong Paths. Closed Fresh Attempts are read-only.
export function HistoryPanel() {
  const { pastAttempts, fresh, kind, lightAttemptId } = useProblemContext();
  return (
    <section aria-labelledby="history-heading" className="min-w-0">
      <SectionHeading id="history-heading">Past Attempts</SectionHeading>
      {pastAttempts.length === 0 && <p className="text-sm text-fg-muted">None yet.</p>}
      <div className="space-y-2">
        {pastAttempts.map((a) => <PastAttempt key={a.id} attempt={a} kind={kind} fresh={fresh} light={Boolean(lightAttemptId)} />)}
      </div>
    </section>
  );
}

function PastAttempt({ attempt, kind, fresh, light }) {
  const labels = wrongPathLabels(kind);
  const hasNotes = Boolean(attempt.tutorNotes?.trim());
  const followUp = !fresh; // closed Fresh Attempts are sealed
  const showAddForm = followUp && !light; // Light Session mode has its own form
  const count = attempt.wrongPaths.length;
  return (
    <details open={hasNotes && attempt.reviewed !== true} className="group rounded-lg border border-line bg-surface">
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 px-3 py-2 text-sm">
        <span>{formatDate(attempt.createdAt)}</span>
        <span className="text-fg-muted">· {count} {count === 1 ? 'Wrong Path' : 'Wrong Paths'}</span>
        {attempt.outcome && <Badge>{attempt.outcome}</Badge>}
        {hasNotes && <Badge tone="accent">Tutor Notes</Badge>}
      </summary>
      <div className="min-w-0 space-y-4 border-t border-line p-3 text-sm">
        {hasNotes && <TutorNotes attempt={attempt} />}
        <RepoLink attempt={attempt} />
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-fg-subtle">First Idea</h4>
          <p className="whitespace-pre-wrap break-words">{attempt.firstIdea || <span className="text-fg-subtle">(empty)</span>}</p>
        </div>
        {count > 0 && (
          <ul className="space-y-2 pl-0" aria-label="Wrong Paths in this Attempt">
            {attempt.wrongPaths.map((w, i) => (
              <WrongPathCard
                key={i}
                wrongPath={w}
                index={i}
                labels={labels}
                mode={followUp ? 'followup' : 'readonly'}
                onEdit={(changes) => editWrongPathAt(attempt.id, i, changes)}
              />
            ))}
          </ul>
        )}
        {showAddForm && (
          <AddWrongPathForm
            withDraft={false}
            labels={labels}
            title={`Add a follow-up Wrong Path to the Attempt of ${formatDate(attempt.createdAt)}`}
            submitLabel="Add follow-up Wrong Path"
            onAdd={(wp) => addWrongPath(attempt.id, wp)}
          />
        )}
        {attempt.workingApproach?.trim() && (
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-fg-subtle">{kind === 'math' ? 'Working steps' : 'Working approach'}</h4>
            <p className="whitespace-pre-wrap break-words">{attempt.workingApproach}</p>
          </div>
        )}
        {attempt.alternativeSolutions.length > 0 && (
          <ul className="space-y-2 pl-0" aria-label="Alternative Solutions in this Attempt">
            {attempt.alternativeSolutions.map((s, i) => <AlternativeCard key={i} solution={s} index={i} editable={false} />)}
          </ul>
        )}
        {attempt.photos?.length > 0 && (
          <div>
            <h4 className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-fg-subtle">Photos of paper work</h4>
            <div className="flex flex-wrap gap-2">
              {attempt.photos.map((name) => (
                <a key={name} href={attemptPhotoUrl(attempt, name)} target="_blank" rel="noopener noreferrer">
                  <img src={attemptPhotoUrl(attempt, name)} alt={`Photo ${name}`} className="max-h-32 rounded border border-line" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

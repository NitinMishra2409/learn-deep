import { useEffect, useId, useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, Panel } from '../../ui/index.jsx';
import { clearWrongPathDraft, problemStore } from '../../state/problemStore.js';
import { useStore } from '../../lib/store.js';
import { WrongPathEvidence, cx, fieldClass } from './bits.jsx';

// Wrong Path and Alternative Solution cards. Wrong Paths are Warm Amber "discoveries",
// Alternative Solutions Emerald. Three modes:
//   'full'      open Attempt: edit description + why, delete (with confirmation)
//   'followup'  closed non-Fresh Attempt: only the "why it fails" text can grow; no delete
//   'readonly'  nothing editable (closed Fresh Attempts, sealed history)
// Runner evidence (`code`, `failingCase`) is always shown read-only and is never part of the
// values these callbacks receive.

export function WrongPathCard({ wrongPath, index, labels, mode = 'readonly', onEdit, onDelete }) {
  const n = index + 1;
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [description, setDescription] = useState(wrongPath.description);
  const [why, setWhy] = useState(wrongPath.whyItFails);
  const id = useId();

  const startEdit = () => {
    setDescription(wrongPath.description);
    setWhy(wrongPath.whyItFails);
    setEditing(true);
  };
  const save = async () => {
    setEditing(false);
    await onEdit(mode === 'full' ? { description, whyItFails: why } : { whyItFails: why });
  };

  return (
    <Panel tone="discovery" as="li" aria-label={`Wrong Path ${n}`} className="list-none p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-discovery">Wrong Path {n}</p>
        {!editing && mode !== 'readonly' && (
          <div className="flex shrink-0 items-center gap-1">
            <Button size="sm" variant="ghost" className="h-7 px-2" aria-label={mode === 'full' ? `Edit Wrong Path ${n}` : `Expand why Wrong Path ${n} fails`} onClick={startEdit}>
              <Pencil aria-hidden size={14} />{mode === 'followup' && <span className="text-xs">Expand why</span>}
            </Button>
            {mode === 'full' && (
              <Button size="sm" variant="ghost" className="h-7 px-2" aria-label={`Delete Wrong Path ${n}`} onClick={() => setConfirming(true)}>
                <Trash2 aria-hidden size={14} />
              </Button>
            )}
          </div>
        )}
      </div>

      {editing ? (
        <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); if (why.trim()) save(); }}>
          {mode === 'full' ? (
            <div>
              <label htmlFor={`${id}-d`} className="mb-1 block text-xs text-fg-muted">{labels.description}</label>
              <textarea id={`${id}-d`} className={cx(fieldClass, 'min-h-16')} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
          ) : (
            <div>
              <p className="text-xs text-fg-muted">{labels.description}</p>
              <p className="whitespace-pre-wrap break-words text-sm">{wrongPath.description}</p>
            </div>
          )}
          <div>
            <label htmlFor={`${id}-w`} className="mb-1 block text-xs text-fg-muted">{labels.why}</label>
            <textarea id={`${id}-w`} className={cx(fieldClass, 'min-h-20')} value={why} onChange={(e) => setWhy(e.target.value)} autoFocus />
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="primary" type="submit" disabled={!why.trim()}>Save</Button>
            <Button size="sm" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <dl className="mt-1.5 space-y-1.5 text-sm">
          <div>
            <dt className="text-xs text-fg-muted">{labels.description}</dt>
            <dd className="whitespace-pre-wrap break-words">{wrongPath.description || <span className="text-fg-subtle">(no description)</span>}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">{labels.why}</dt>
            <dd className="whitespace-pre-wrap break-words">{wrongPath.whyItFails}</dd>
          </div>
        </dl>
      )}

      <WrongPathEvidence wrongPath={wrongPath} />

      {confirming && (
        <div role="alertdialog" aria-label={`Delete Wrong Path ${n}?`} className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-line-strong bg-raised p-2 text-sm">
          <span>Delete this Wrong Path? This cannot be undone.</span>
          <Button size="sm" variant="primary" onClick={() => { setConfirming(false); onDelete(); }}>Yes, delete</Button>
          <Button size="sm" onClick={() => setConfirming(false)}>Keep it</Button>
        </div>
      )}
    </Panel>
  );
}

export function AlternativeCard({ solution, index, editable, onEdit, onDelete }) {
  const n = index + 1;
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState(solution.description);
  const id = useId();
  return (
    <Panel tone="mastered" as="li" aria-label={`Alternative Solution ${n}`} className="list-none p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-mastered">Alternative Solution {n}</p>
        {editable && !editing && (
          <div className="flex shrink-0 items-center gap-1">
            <Button size="sm" variant="ghost" className="h-7 px-2" aria-label={`Edit Alternative Solution ${n}`} onClick={() => { setText(solution.description); setEditing(true); }}>
              <Pencil aria-hidden size={14} />
            </Button>
            <Button size="sm" variant="ghost" className="h-7 px-2" aria-label={`Delete Alternative Solution ${n}`} onClick={() => setConfirming(true)}>
              <Trash2 aria-hidden size={14} />
            </Button>
          </div>
        )}
      </div>
      {editing ? (
        <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { setEditing(false); onEdit(text); } }}>
          <label htmlFor={id} className="sr-only">Alternative Solution {n}</label>
          <textarea id={id} className={cx(fieldClass, 'min-h-20')} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          <div className="flex gap-2">
            <Button size="sm" variant="primary" type="submit" disabled={!text.trim()}>Save</Button>
            <Button size="sm" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm">{solution.description}</p>
      )}
      {confirming && (
        <div role="alertdialog" aria-label={`Delete Alternative Solution ${n}?`} className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-line-strong bg-raised p-2 text-sm">
          <span>Delete this Alternative Solution?</span>
          <Button size="sm" variant="primary" onClick={() => { setConfirming(false); onDelete(); }}>Yes, delete</Button>
          <Button size="sm" onClick={() => setConfirming(false)}>Keep it</Button>
        </div>
      )}
    </Panel>
  );
}

// "Add Wrong Path" form. With a runner draft ("Capture as Wrong Path") it is prefilled, shows the
// captured evidence and focuses the required "why" field. `onAdd` gets { description, whyItFails, code?, failingCase? }.
export function AddWrongPathForm({ labels, onAdd, title = 'Add a Wrong Path', submitLabel = 'Add Wrong Path', withDraft = true }) {
  const draft = useStore(problemStore, (s) => (withDraft ? s.wrongPathDraft : null));
  const [description, setDescription] = useState('');
  const [why, setWhy] = useState('');
  const whyRef = useRef(null);
  const boxRef = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!draft) return;
    setDescription(draft.description ?? '');
    boxRef.current?.scrollIntoView?.({ block: 'nearest' });
    whyRef.current?.focus();
  }, [draft?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e) => {
    e.preventDefault();
    if (!why.trim()) return;
    const evidence = draft ? { code: draft.code, failingCase: draft.failingCase } : {};
    setDescription('');
    setWhy('');
    if (draft) clearWrongPathDraft();
    await onAdd({ description, whyItFails: why, ...evidence });
  };

  return (
    <form ref={boxRef} onSubmit={submit} aria-label={title} className="space-y-2 rounded-lg border border-dashed border-discovery/50 p-3">
      <p className="flex items-center gap-1.5 text-sm font-medium text-discovery"><Plus aria-hidden size={14} />{title}</p>
      <div>
        <label htmlFor={`${id}-d`} className="mb-1 block text-xs text-fg-muted">{labels.description}</label>
        <textarea id={`${id}-d`} className={cx(fieldClass, 'min-h-16')} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      {draft && (draft.code !== undefined || draft.failingCase) && (
        <div>
          <WrongPathEvidence wrongPath={draft} />
          <button type="button" className="mt-1 cursor-pointer text-xs text-fg-muted underline" onClick={clearWrongPathDraft}>Discard captured evidence</button>
        </div>
      )}
      <div>
        <label htmlFor={`${id}-w`} className="mb-1 block text-xs text-fg-muted">{labels.why} (required)</label>
        <textarea id={`${id}-w`} ref={whyRef} className={cx(fieldClass, 'min-h-16')} placeholder={labels.whyPlaceholder} value={why} onChange={(e) => setWhy(e.target.value)} required />
      </div>
      <Button type="submit" variant="primary" size="sm" disabled={!why.trim()}>{submitLabel}</Button>
    </form>
  );
}

export function AddAlternativeForm({ onAdd }) {
  const [text, setText] = useState('');
  const id = useId();
  return (
    <form
      aria-label="Add an Alternative Solution"
      className="space-y-2 rounded-lg border border-dashed border-mastered/50 p-3"
      onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; const value = text; setText(''); onAdd(value); }}
    >
      <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-medium text-mastered"><Plus aria-hidden size={14} />Alternative Solution</label>
      <textarea id={id} className={cx(fieldClass, 'min-h-16')} placeholder="A second, different correct approach" value={text} onChange={(e) => setText(e.target.value)} />
      <Button type="submit" variant="outline" size="sm" disabled={!text.trim()}>Add Alternative Solution</Button>
    </form>
  );
}

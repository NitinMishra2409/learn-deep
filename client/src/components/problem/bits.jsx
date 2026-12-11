import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '../../ui/index.jsx';
import { retrySave, useProblemContext } from '../../state/problemStore.js';

export const cx = (...parts) => parts.filter(Boolean).join(' ');

// Shared look of every text input in the workspace.
export const fieldClass = 'block w-full rounded-md border border-line-strong bg-raised px-3 py-2 text-sm text-fg placeholder:text-fg-subtle';

export const formatDate = (iso) => {
  try {
    return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export async function writeClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = Object.assign(document.createElement('textarea'), { value: text });
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand?.('copy') ?? false;
    area.remove();
    return ok;
  }
}

// One-click copy with visible "Copied" feedback. `label` is the accessible name.
export function CopyButton({ text, label = 'Copy', className }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Button
      size="sm"
      variant="ghost"
      className={cx('h-7 px-2 text-xs', className)}
      aria-label={label}
      onClick={async () => {
        if (!(await writeClipboard(text))) return;
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check aria-hidden size={13} /> : <Copy aria-hidden size={13} />}
      <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
    </Button>
  );
}

// Live autosave feedback: Saved / Saving… / Not saved: <reason> with a Retry button.
export function SaveStatus() {
  const { save } = useProblemContext();
  return (
    <span className="inline-flex items-center gap-2 text-xs" role="status" aria-live="polite">
      {save.status === 'saving' && <span className="text-fg-muted">Saving…</span>}
      {(save.status === 'saved' || save.status === 'idle') && <span className="text-mastered">Saved</span>}
      {save.status === 'error' && (
        <>
          <span className="text-fail">Not saved: {save.error}</span>
          <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => retrySave()}>Retry</Button>
        </>
      )}
    </span>
  );
}

// Runner evidence captured on a Wrong Path (`code`, `failingCase`). Always read-only.
// Rose is reserved for raw runner failures, which is what this block shows.
export function WrongPathEvidence({ wrongPath }) {
  if (!wrongPath || (wrongPath.code === undefined && !wrongPath.failingCase)) return null;
  const c = wrongPath.failingCase;
  const fields = c && !c.hidden
    ? [['input', 'Input'], ['expected', 'Expected'], ['actual', 'Your output'], ['error', 'Error'], ['compileOutput', 'Compiler output']]
        .filter(([key]) => c[key] != null && c[key] !== '')
    : [];
  return (
    <div className="mt-2 space-y-2 rounded-md border border-fail/30 bg-fail-soft p-2.5 text-xs" aria-label="Runner evidence" role="group">
      {wrongPath.code !== undefined && (
        <div>
          <p className="mb-1 font-medium text-fg-muted">Code (read-only)</p>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-canvas/60 p-2">{wrongPath.code}</pre>
        </div>
      )}
      {c && (
        <div>
          <p className="mb-1 font-medium text-fail">Failing case: {c.verdict}{c.hidden ? ' (hidden case, input not shown)' : ''}</p>
          {fields.map(([key, label]) => (
            <div key={key} className="mb-1">
              <p className="text-fg-subtle">{label}</p>
              <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words rounded bg-canvas/60 p-2">{c[key]}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SectionHeading({ id, children, aside }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 id={id}>{children}</h2>
      {aside}
    </div>
  );
}

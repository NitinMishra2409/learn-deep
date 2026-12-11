import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../ui/index.jsx';
import { useStore } from '../../lib/store.js';
import { askStore, saveAskSetup, skipAskSetup } from '../../state/askStore.js';

// The Ask setup dialog: shown on load when no provider key is set and setup wasn't skipped,
// or from the Ask drawer's "Add keys". A native modal <dialog> supplies the focus trap and
// focus return; Escape acts like Skip.
export function AskSetup() {
  const ref = useRef(null);
  const open = useStore(askStore, (s) => s.setupOpen);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="ask-setup-title"
      onCancel={(e) => { e.preventDefault(); skipAskSetup(); }}
      className="m-auto w-[min(28rem,calc(100vw-1.5rem))] max-w-none rounded-xl border border-line-strong bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/50"
    >
      {open && <SetupForm />}
    </dialog>
  );
}

function SetupForm() {
  const id = useId();
  const [provider, setProvider] = useState('sarvam');
  const [key, setKey] = useState('');
  const [deepgramKey, setDeepgramKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await saveAskSetup({ provider, key, ...(deepgramKey.trim() ? { deepgramKey } : {}) });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const field = 'w-full rounded-md border border-line-strong bg-raised p-2 text-sm text-fg';
  return (
    <form onSubmit={save} className="space-y-3 p-5">
      <h2 id="ask-setup-title" className="text-lg">Set up Ask</h2>
      <p className="text-sm text-fg-muted">Ask uses your own AI key. It is saved in the <code className="font-mono">.env</code> file in your Learning Folder and never shown again.</p>
      <div>
        <label htmlFor={`${id}-provider`} className="mb-1 block text-sm font-medium">Provider</label>
        <select id={`${id}-provider`} autoFocus value={provider} onChange={(e) => setProvider(e.target.value)} className={field}>
          <option value="sarvam">Sarvam</option>
          <option value="claude">Claude</option>
          <option value="nvidia">NVIDIA</option>
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-key`} className="mb-1 block text-sm font-medium">API key</label>
        <input id={`${id}-key`} type="password" required autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} className={field} />
      </div>
      <div>
        <label htmlFor={`${id}-deepgram`} className="mb-1 block text-sm font-medium">Deepgram key (optional, for voice input)</label>
        <input id={`${id}-deepgram`} type="password" autoComplete="off" value={deepgramKey} onChange={(e) => setDeepgramKey(e.target.value)} className={field} />
      </div>
      {error && <p role="alert" className="text-sm text-fail">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <Button onClick={skipAskSetup} disabled={busy}>Skip</Button>
        <Button type="submit" variant="primary" disabled={busy || !key.trim()}>Save</Button>
      </div>
    </form>
  );
}

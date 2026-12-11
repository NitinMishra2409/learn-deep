import { useEffect, useId, useRef, useState } from 'react';
import { Link2, Mic, Send, Square, X } from 'lucide-react';
import { Badge, Button, Kbd } from '../../ui/index.jsx';
import { useStore } from '../../lib/store.js';
import { requestFirstIdeaFocus, useProblemContext } from '../../state/problemStore.js';
import { askStore, GENERAL, loadAsk, sendAnimate, sendAsk, setAskDraft, setAskOpen, setAskTab, setAskView, toggleAsk, transcribeAsk } from '../../state/askStore.js';
import { AnimationPlayer } from './AnimationPlayer.jsx';

// The global slide-over Ask Drawer. Mounted once in Shell (outside <Routes>), so opening or
// closing it never unmounts a page: scroll position and unsaved Attempt text are untouched.
// A native modal <dialog> supplies the focus trap, Escape and focus return to the opener.
export function AskDrawer() {
  const ref = useRef(null);
  const open = useStore(askStore, (s) => s.open);

  useEffect(() => {
    const onKey = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'j') return;
      event.preventDefault();
      toggleAsk();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Ask"
      onClose={() => setAskOpen(false)}
      onClick={(e) => { if (e.target === e.currentTarget) setAskOpen(false); }}
      className="ask-drawer fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-[min(32rem,100vw)] max-w-none overflow-hidden border-l border-line-strong bg-canvas p-0 text-fg shadow-2xl backdrop:bg-black/40"
    >
      {open && <DrawerBody />}
    </dialog>
  );
}

const MODES = {
  'first-idea': { label: 'Write your First Idea first', tone: 'discovery', why: 'Ask is paused until your open Attempt has a First Idea.' },
  hint: { label: 'Hint Mode · Guiding questions only', tone: 'accent', why: 'No solutions or code until the Attempt is closed and the Reference Solution unlocks.' },
  full: { label: 'Full Answer Mode', tone: 'mastered', why: 'Full answers, solutions and code are allowed here.' },
};

function DrawerBody() {
  const id = useId();
  const ctx = useProblemContext();
  const { tab, contexts, drafts, view } = useStore(askStore);
  const inProblem = ctx.status === 'ready' && Boolean(ctx.problemId);
  const active = inProblem && tab === 'problem' ? 'problem' : 'general';
  const key = active === 'problem' ? ctx.problemId : GENERAL;
  const state = contexts[key] ?? { status: 'loading', enabled: true, exchanges: [], pending: null, error: null };
  const draft = drafts[key] ?? '';
  const mode = active === 'problem' ? ctx.askMode : 'full';
  const info = MODES[mode];
  const textRef = useRef(null);
  const animating = view === 'animate' && Boolean(state.animate);
  const limit = animating ? 2000 : 8000;

  // Opening inside a Problem starts on This Problem; elsewhere there is only General Ask.
  useEffect(() => { setAskTab(inProblem ? 'problem' : 'general'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadAsk(key); }, [key]);

  const blocked = (animating ? false : state.enabled === false) || mode === 'first-idea';
  const busy = state.pending !== null;
  const canSend = !blocked && !busy && draft.trim().length > 0 && draft.length <= limit;

  useEffect(() => { if (!blocked && state.status === 'ready') textRef.current?.focus(); }, [key, blocked, state.status]);

  const submit = (event) => {
    event?.preventDefault();
    if (canSend) (animating ? sendAnimate : sendAsk)(key, draft.trim());
  };

  const jump = () => {
    setAskOpen(false);
    setTimeout(requestFirstIdeaFocus, 50);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <h2 className="text-lg">Ask</h2>
        <span className="hidden text-xs text-fg-subtle sm:inline"><Kbd>⌘/Ctrl</Kbd> <Kbd>J</Kbd></span>
        <Button size="sm" variant="ghost" className="ml-auto" aria-label="Close Ask" onClick={() => setAskOpen(false)}><X aria-hidden size={16} /></Button>
      </div>

      {inProblem && (
        <div role="tablist" aria-label="Ask context" className="flex gap-1 border-b border-line px-3 pt-2">
          {[['problem', 'This Problem'], ['general', 'General Ask']].map(([value, label]) => (
            <button
              key={value}
              role="tab"
              type="button"
              id={`${id}-tab-${value}`}
              aria-selected={active === value}
              aria-controls={`${id}-panel`}
              tabIndex={active === value ? 0 : -1}
              onClick={() => setAskTab(value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.preventDefault();
                  setAskTab(value === 'problem' ? 'general' : 'problem');
                  setTimeout(() => document.getElementById(`${id}-tab-${value === 'problem' ? 'general' : 'problem'}`)?.focus(), 0);
                }
              }}
              className={`-mb-px cursor-pointer border-b-2 px-3 py-2 text-sm font-medium ${active === value ? 'border-accent text-fg' : 'border-transparent text-fg-muted hover:text-fg'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div id={`${id}-panel`} role={inProblem ? 'tabpanel' : undefined} aria-labelledby={inProblem ? `${id}-tab-${active}` : undefined} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-2 px-4 pt-3">
          <div className="flex flex-wrap items-center gap-2" role="status" aria-label="Ask mode">
            <Badge tone={info.tone}>{info.label}</Badge>
            {state.animate && (
              <div role="group" aria-label="Ask or animate" className="ml-auto flex rounded-md border border-line-strong p-0.5">
                {[['ask', 'Ask'], ['animate', 'Animate']].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={view === value}
                    onClick={() => setAskView(value)}
                    className={`cursor-pointer rounded px-2 py-0.5 text-xs font-medium ${view === value ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {mode === 'first-idea' && (
              <Button size="sm" variant="outline" onClick={jump}><Link2 aria-hidden size={13} /> Jump to First Idea</Button>
            )}
          </div>
          <p className="text-xs text-fg-subtle">
            {active === 'general' ? 'General Ask is outside any Attempt. Full answers are allowed. ' : ''}{info.why}
          </p>
        </div>

        {state.enabled === false && !animating && <SetupCard />}

        {animating ? (
          <div aria-live="polite" className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-3">
            {state.pending ? <p className="text-sm text-fg-muted">Animating “{state.pending}”…</p>
              : state.animation?.steps ? <AnimationPlayer animation={state.animation} onRegenerate={() => sendAnimate(key, state.animationRequest, { regenerate: true })} />
                : state.animation ? <p className="text-sm">{state.animation.message} Animations can show arrays, grids, trees, graphs, linked lists, hash maps, call stacks and maths worked line by line. This request was logged.</p>
                  : <p className="text-sm text-fg-muted">Ask for an Animation, for example “animate binary search”. It plays the idea step by step on a small example.</p>}
          </div>
        ) : (
        <div role="log" aria-label="Ask exchanges" aria-live="polite" tabIndex={0} className="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-3">
          {state.status === 'loading' && <p className="text-sm text-fg-muted">Loading earlier questions…</p>}
          {state.status === 'error' && <p className="text-sm text-fail">Could not load Ask history: {state.error}</p>}
          {state.status === 'ready' && state.exchanges.length === 0 && !state.pending && (
            <p className="text-sm text-fg-muted">{active === 'problem' ? 'No questions about this Problem yet.' : 'No General Ask questions yet.'}</p>
          )}
          {state.exchanges.map((e) => <Exchange key={e.timestamp + e.question} exchange={e} />)}
          {state.pending && (
            <article className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">You</p>
              <p className="whitespace-pre-wrap text-sm">{state.pending}</p>
              <p className="text-sm text-fg-muted">Thinking…</p>
            </article>
          )}
        </div>
        )}

        <form onSubmit={submit} className="border-t border-line p-3">
          {state.error && state.status === 'ready' && <p role="alert" className="mb-2 text-sm text-fail">{state.error}</p>}
          <label htmlFor={`${id}-q`} className="mb-1 block text-sm font-medium">{animating ? 'What to animate' : 'Your question'}</label>
          <textarea
            id={`${id}-q`}
            ref={textRef}
            rows={3}
            maxLength={limit}
            disabled={blocked}
            value={draft}
            onChange={(e) => setAskDraft(key, e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e); }}
            placeholder={animating && !blocked ? 'e.g. animate binary search' : blocked ? (state.enabled === false ? 'Ask is not set up yet' : 'Write your First Idea first') : active === 'problem' ? 'Ask about this Problem…' : 'Ask anything…'}
            className="w-full resize-y rounded-md border border-line-strong bg-surface p-2 text-sm text-fg disabled:opacity-60"
          />
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xs text-fg-subtle"><Kbd>⌘/Ctrl</Kbd> <Kbd>Enter</Kbd> to send</span>
            {state.voice && <VoiceButton askKey={key} disabled={blocked || busy} />}
            <Button type="submit" variant="primary" size="sm" className={state.voice ? undefined : 'ml-auto'} disabled={!canSend}><Send aria-hidden size={13} /> {animating ? 'Animate' : 'Send question'}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Records from the microphone until pressed again, then puts the transcript into the question box.
function VoiceButton({ askKey, disabled }) {
  const [phase, setPhase] = useState('idle'); // 'idle' | 'recording' | 'transcribing'
  const [error, setError] = useState(null);
  const recorder = useRef(null);

  // Closing the drawer mid-recording must release the microphone.
  useEffect(() => () => recorder.current?.state === 'recording' && recorder.current.stop(), []);

  const start = async () => {
    setError(null);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('Microphone access was blocked.');
      return;
    }
    const chunks = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((track) => track.stop());
      setPhase('transcribing');
      try {
        await transcribeAsk(askKey, new Blob(chunks, { type: rec.mimeType.split(';')[0] }));
      } catch (err) {
        setError(err.message);
      }
      setPhase('idle');
    };
    recorder.current = rec;
    rec.start();
    setPhase('recording');
  };

  const recording = phase === 'recording';
  return (
    <>
      {error && <span role="alert" className="text-xs text-fail">{error}</span>}
      <Button
        type="button"
        size="sm"
        variant={recording ? 'primary' : 'outline'}
        className="ml-auto"
        disabled={disabled || phase === 'transcribing'}
        aria-pressed={recording}
        onClick={() => (recording ? recorder.current.stop() : start())}
      >
        {recording ? <Square aria-hidden size={13} /> : <Mic aria-hidden size={13} />}
        {recording ? 'Stop' : phase === 'transcribing' ? 'Transcribing…' : 'Speak'}
      </Button>
    </>
  );
}

function Exchange({ exchange }) {
  return (
    <article className="space-y-1.5">
      <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">You</p>
      <p className="whitespace-pre-wrap text-sm">{exchange.question}</p>
      <p className="pt-1 text-xs font-medium uppercase tracking-wide text-fg-subtle">
        Tutor{' '}
        <span className="normal-case tracking-normal">· {exchange.attemptOpen ? 'Hint Mode' : 'Full Answer Mode'}</span>
      </p>
      <p className="whitespace-pre-wrap rounded-md bg-surface p-2.5 text-sm">{exchange.answer}</p>
    </article>
  );
}

function SetupCard() {
  return (
    <section aria-label="Ask setup" className="mx-4 mt-3 rounded-lg border border-line-strong bg-surface p-3 text-sm">
      <h3 className="mb-1 text-base">Ask is not set up yet</h3>
      <p className="text-fg-muted">Add an API key to the <code className="font-mono">.env</code> file in the project folder, then restart the server.</p>
      <pre className="my-2 overflow-x-auto rounded-md bg-raised p-2 font-mono text-xs">{'ASK_PROVIDER=sarvam\nSARVAM_API_KEY=your-key-here'}</pre>
      <p className="text-fg-muted">Or use Claude instead:</p>
      <pre className="my-2 overflow-x-auto rounded-md bg-raised p-2 font-mono text-xs">{'ASK_PROVIDER=claude\nANTHROPIC_API_KEY=your-key-here'}</pre>
      <p className="text-fg-muted">Or NVIDIA, with a key from build.nvidia.com:</p>
      <pre className="my-2 overflow-x-auto rounded-md bg-raised p-2 font-mono text-xs">{'ASK_PROVIDER=nvidia\nNVIDIA_API_KEY=nvapi-your-key-here'}</pre>
      <p className="text-fg-muted">For voice input, also add a Deepgram key:</p>
      <pre className="my-2 overflow-x-auto rounded-md bg-raised p-2 font-mono text-xs">{'DEEPGRAM_API_KEY=your-key-here'}</pre>
      <p className="text-xs text-fg-subtle">Keys stay on the server and are never sent to the browser. The rest of Learn Deep works without Ask.</p>
    </section>
  );
}

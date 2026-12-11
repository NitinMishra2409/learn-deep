import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Feather, X } from 'lucide-react';
import { Button, Panel } from '../../ui/index.jsx';
import { api, ApiError } from '../../lib/api.js';
import { useStore } from '../../lib/store.js';
import { finishSession, refreshSession, sessionStore } from '../../state/sessionStore.js';
import { clearLightTask, lightStore, recallLightTask, rememberLightTask, setDrawerOpen } from '../../state/lightStore.js';
import { refreshActivity } from '../../state/activityStore.js';
import { refreshReviewCount } from '../../state/catalogStore.js';

// Secondary, calm card: a 10-15 minute Light Session for low-energy days. The server picks
// the task (POST /api/light): either an earlier Attempt to add one Wrong Path (we navigate
// to it) or an unpassed Depth Check question (answered in the focus drawer below).
export function LightSessionCard() {
  const navigate = useNavigate();
  const activeSession = useStore(sessionStore, (s) => s.activeSession);
  const { sessionId, task: remembered } = useStore(lightStore);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const lightId = activeSession?.kind === 'light' ? activeSession.id : null;
  const running = lightId && sessionId === lightId ? remembered : null;

  // After a reload the task comes back from sessionStorage.
  useEffect(() => { if (lightId) recallLightTask(lightId); }, [lightId]);

  async function start() {
    setBusy(true);
    setMessage(null);
    try {
      const { task, session } = await api.post('/api/light');
      rememberLightTask(session.id, task, { open: task.kind === 'depth' });
      await refreshSession(); // a started Light Session counts toward the streak right away
      if (task.kind === 'wrong-path') navigate(task.href);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && err.body?.activeSession) {
        await refreshSession();
        setMessage('A Session is already running. Finish it before starting a Light Session.');
      } else {
        setMessage(err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel aria-labelledby="light-title" className="flex flex-col justify-between gap-3">
      <div>
        <h2 id="light-title" className="flex items-center gap-2 text-lg"><Feather aria-hidden size={17} className="text-fg-subtle" /> Low energy?</h2>
        <p className="mt-1 text-sm text-fg-muted">
          A Light Session takes 10–15 minutes: answer one Depth Check question, or record one more Wrong Path on an earlier Attempt. It still counts toward your streak.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {running?.kind === 'depth' && (
          <Button variant="primary" onClick={() => setDrawerOpen(true)}>Continue Light Session</Button>
        )}
        {running?.kind === 'wrong-path' && (
          <Link to={running.href} className="text-sm text-accent underline">Open the Attempt for your Wrong Path</Link>
        )}
        {!running && (
          <Button disabled={busy || !!activeSession} onClick={start} title={activeSession ? 'Finish your running Session first' : undefined}>
            Start Light Session
          </Button>
        )}
      </div>
      {message && <p role="alert" className="text-sm text-gap">{message}</p>}
    </Panel>
  );
}

// Distraction-free Depth Check answer. Saves the answer for Review (it never passes the
// Depth Check) and finishes the Light Session. Escape closes it without finishing.
export function LightFocusDrawer() {
  const { sessionId, task, drawerOpen } = useStore(lightStore);
  const activeSession = useStore(sessionStore, (s) => s.activeSession);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const area = useRef(null);
  const open = drawerOpen && task?.kind === 'depth' && activeSession?.kind === 'light' && activeSession.id === sessionId;

  useEffect(() => {
    if (!open) return undefined;
    area.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') setDrawerOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/light/answers', { topicId: task.topicId, questionId: task.questionId, answer });
      await finishSession();
      clearLightTask();
      setAnswer('');
      refreshActivity();
      refreshReviewCount();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-canvas/70 backdrop-blur-sm">
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Light Session focus"
        onSubmit={save}
        className="flex h-full w-full max-w-xl flex-col gap-4 border-l border-line-strong bg-surface p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-fg-subtle">Light Session · Depth Check</p>
          <button type="button" aria-label="Close focus drawer" className="rounded p-1 text-fg-muted hover:bg-raised hover:text-fg" onClick={() => setDrawerOpen(false)}>
            <X aria-hidden size={18} />
          </button>
        </div>
        <h2 className="text-2xl">{task.question}</h2>
        <label htmlFor="light-answer" className="text-sm text-fg-muted">Your answer. Write it in your own words; your tutor judges it in Review.</label>
        <textarea
          id="light-answer"
          ref={area}
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
          className="min-h-48 flex-1 resize-none rounded-md border border-line-strong bg-raised p-3 font-serif text-base leading-relaxed text-fg"
        />
        {error && <p role="alert" className="text-sm text-gap">{error}</p>}
        <Button type="submit" variant="primary" disabled={busy || !answer.trim()}>Save Answer &amp; Finish Light Session</Button>
      </form>
    </div>
  );
}

import { api, ApiError } from '../lib/api.js';
import { createStore } from '../lib/store.js';

// Server-persisted Session state for the Top Bar and any screen that needs it.
//
//   status        'loading' | 'ready' | 'error'
//   activeSession null or { id, date, track, kind, startedAt }  (from GET /api/today)
//   streak        daily streak (days)
//   suggested     today's weight-suggested Track ids, first is the pre-selection
//   week          7 arrays (Mon..Sun) of the weight-suggested Track ids per weekday; weekday is today's index
//   offsetMs      server clock minus client clock, for exact countdowns (lib/timer.js)
//   notice        last user-facing message, e.g. { kind: 'finished' | 'conflict' | 'error', text }
//
// The store is module-level, so it survives route changes; a reload recovers it from the
// server. Screens call `refresh()` after anything that can change the streak (e.g. a Light
// Session started elsewhere) and read with useStore(sessionStore, selector).
export const sessionStore = createStore({
  status: 'loading',
  activeSession: null,
  streak: 0,
  suggested: [],
  week: [],
  weekday: 0,
  offsetMs: 0,
  notice: null,
});

function apply(today) {
  sessionStore.setState({
    status: 'ready',
    activeSession: today.activeSession ?? null,
    streak: today.streak,
    suggested: today.suggested ?? [],
    week: today.week ?? [],
    weekday: today.weekday ?? 0,
    offsetMs: today.now ? new Date(today.now).getTime() - Date.now() : 0,
  });
}

export async function refreshSession() {
  try {
    apply(await api.get('/api/today'));
  } catch (err) {
    if (sessionStore.getState().status === 'loading') sessionStore.setState({ status: 'error' });
    console.error(err);
  }
}

// Starts a Session on `track`. A 409 means another unfinished Session exists (another tab,
// or a stale page): adopt it rather than create a second one.
export async function startSession(track, kind = 'full') {
  try {
    await api.post('/api/sessions', { track, kind });
    sessionStore.setState({ notice: null });
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      sessionStore.setState({ notice: { kind: 'conflict', text: 'A Session is already running. Finish it before starting another.' } });
    } else {
      sessionStore.setState({ notice: { kind: 'error', text: err.message } });
    }
  }
  await refreshSession(); // the server is the source of truth: re-read it either way
}

export async function finishSession() {
  const active = sessionStore.getState().activeSession;
  if (!active) return;
  try {
    const finished = await api.post(`/api/sessions/${active.id}/finish`);
    sessionStore.setState({ notice: { kind: 'finished', text: `Session saved · ${finished.minutes} min` } });
  } catch (err) {
    sessionStore.setState({ notice: { kind: 'error', text: err.message } });
  }
  await refreshSession();
}

export function dismissNotice() {
  sessionStore.setState({ notice: null });
}

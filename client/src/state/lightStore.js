import { api } from '../lib/api.js';
import { createStore } from '../lib/store.js';
import { refreshSession } from './sessionStore.js';

// The task a running Light Session was given by POST /api/light. The server logs the
// Session but only returns the task once, so it is remembered per Session id (also in
// sessionStorage, so a reload keeps the Depth Check drawer reachable).
//   task    { kind: 'depth', track, topicId, questionId, question } | { kind: 'wrong-path', ..., href }
export const lightStore = createStore({ sessionId: null, task: null, drawerOpen: false });
const KEY = 'learn-deep:light-task';

export function rememberLightTask(sessionId, task, { open = false } = {}) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ sessionId, task })); } catch { /* private mode */ }
  lightStore.setState({ sessionId, task, drawerOpen: open });
}

// Task for `sessionId`, or null when it is not a Light Session we know about.
export function recallLightTask(sessionId) {
  const current = lightStore.getState();
  if (current.sessionId === sessionId) return current.task;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    if (saved?.sessionId === sessionId) {
      lightStore.setState({ sessionId, task: saved.task });
      return saved.task;
    }
  } catch { /* nothing saved */ }
  return null;
}

export function setDrawerOpen(drawerOpen) {
  lightStore.setState({ drawerOpen });
}

export function clearLightTask() {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  lightStore.setState({ sessionId: null, task: null, drawerOpen: false });
}

// Starts a Light Session (POST /api/light), remembers its task and re-reads the Session so the
// streak and Top Bar update. Resolves to the task; throws ApiError (409 = a Session is already
// running). Used by the Today card and the Command Palette.
export async function startLightSession() {
  const { task, session } = await api.post('/api/light');
  rememberLightTask(session.id, task, { open: task.kind === 'depth' });
  await refreshSession();
  return task;
}

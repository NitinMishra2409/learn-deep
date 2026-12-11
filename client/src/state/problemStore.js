import { api } from '../lib/api.js';
import { createStore, useStore } from '../lib/store.js';
import { createAttemptSaver } from '../lib/attemptSaver.js';
import { askMode as deriveAskMode, unlockChecklist } from '../lib/gate.js';
import { editAlternative, editWrongPath, newWrongPath, removeAt } from '../lib/attemptEdits.js';
import { refreshReviewCount } from './catalogStore.js';

// The Problem Workspace's data: the current Problem, its Attempts, autosave status and the
// small amount of cross-panel UI state (Wrong Path draft, code tool text).
//
// EXTENSION POINT FOR OTHER SCREENS (Ask drawer #42, Fresh mode #41, code workbench #39):
//   useProblemContext()   React hook -> the derived, read-only view below
//   getProblemContext()   same, outside React
//   problemStore          raw store (subscribe/getState) if you need more
//
//   ProblemContext = {
//     status        'idle' | 'loading' | 'ready' | 'error'   (idle = no Problem screen open)
//     problemId, problem   problem is GET /api/problems/:id (no solution/tests) or null
//     kind          'code' | 'project' | 'drill' | 'math' | null
//     fresh         true for a Fresh Problem
//     attempt       the OPEN Attempt (local, includes unsaved typing) or null
//     attempts      all Attempts newest first; pastAttempts = the closed ones
//     firstIdeaWritten   open Attempt has a non-blank First Idea
//     gate          { unlocked, solvedByTutor, items: [{ id, label, done }] }  (Reference Solution)
//     askMode       'first-idea' | 'hint' | 'full'   (mirrors src/ask.js; see lib/gate.js)
//     save          { status: 'idle'|'saving'|'saved'|'error', error }
//     lightAttemptId  set while the screen is in Light Session Wrong-Path Mode
//   }
// The context is cleared (status 'idle', problemId null) when the Problem screen unmounts.
const initial = {
  status: 'idle',
  error: null,
  errorStatus: null,
  problemId: null,
  problem: null,
  attempts: [],
  attemptsError: null,
  lightAttemptId: null,
  save: { status: 'idle', error: null },
  // Wrong Path being drafted from a runner failure ("Capture as Wrong Path"): { id, description, code?, failingCase? }.
  // The notebook shows it prefilled with its evidence and focuses "Why it fails".
  wrongPathDraft: null,
  // State of the Tools area that must survive tab switches and layout changes.
  // `bypassFor`: the Attempt id ('none' when there is no Attempt) for which the learner clicked through
  // the "First Idea First" soft gate.
  tool: { code: '', customInput: '', result: null, running: false, bypassFor: null },
  // Bumped to ask the notebook to focus the First Idea field.
  firstIdeaFocus: 0,
};

export const problemStore = createStore(initial);

// Fields the notebook owns locally (optimistic); a save response never overwrites them.
const LOCAL_OWNED = ['firstIdea', 'workingApproach', 'wrongPaths', 'alternativeSolutions'];

const keyOf = (problemId, attemptId) => `${problemId}|${attemptId}`;
const enc = encodeURIComponent;

const saver = createAttemptSaver({
  send: (key, fields) => {
    const [problemId, attemptId] = key.split('|');
    return api.patch(`/api/problems/${enc(problemId)}/attempts/${enc(attemptId)}`, fields, { keepalive: true });
  },
  onChange: (save) => problemStore.setState({ save }),
  onSaved: (key, saved) => {
    const [problemId] = key.split('|');
    if (problemStore.getState().problemId === problemId) mergeFromServer(saved);
  },
});

// Merge a server copy of an Attempt without clobbering what the learner has typed since.
function mergeFromServer(saved) {
  const keep = Object.fromEntries(LOCAL_OWNED.map((f) => [f, undefined]));
  problemStore.setState((s) => ({
    attempts: s.attempts.map((a) => {
      if (a.id !== saved.id) return a;
      const next = { ...saved };
      for (const f of Object.keys(keep)) next[f] = a[f];
      return next;
    }),
  }));
}
export const mergeAttempt = mergeFromServer;

function applyLocal(attemptId, fields) {
  problemStore.setState((s) => ({ attempts: s.attempts.map((a) => (a.id === attemptId ? { ...a, ...fields } : a)) }));
}

const currentKey = (attemptId) => keyOf(problemStore.getState().problemId, attemptId);
const attemptById = (id) => problemStore.getState().attempts.find((a) => a.id === id);

let loadToken = 0;
let hooksInstalled = false;

function installFlushHooks() {
  if (hooksInstalled || typeof document === 'undefined') return;
  hooksInstalled = true;
  // Unsaved typing goes out as soon as the tab is hidden or the page is closed.
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });
  window.addEventListener('pagehide', () => { flushSaves(); });
}

export const flushSaves = () => saver.flush();
export const retrySave = flushSaves;

export async function loadProblem(id, { lightAttemptId = null } = {}) {
  installFlushHooks();
  await flushSaves(); // the previous Problem's typing first
  const token = ++loadToken;
  problemStore.setState({ ...initial, status: 'loading', problemId: id, lightAttemptId });
  let problem;
  try {
    problem = await api.get(`/api/problems/${enc(id)}`);
  } catch (err) {
    if (token === loadToken) problemStore.setState({ status: 'error', error: err.message, errorStatus: err.status ?? null });
    return;
  }
  let attempts = [];
  let attemptsError = null;
  try {
    attempts = await api.get(`/api/problems/${enc(id)}/attempts`);
  } catch (err) {
    attemptsError = err.message; // e.g. 403 while a Fresh Attempt on this Topic is open (history sealed)
  }
  if (token !== loadToken) return;
  const lastCode = attempts.find((a) => a.status === 'open')?.runs?.at(-1)?.code;
  problemStore.setState({
    status: 'ready', problem, attempts, attemptsError,
    tool: { ...initial.tool, code: lastCode ?? STARTER_CODE },
  });
}

export const STARTER_CODE = '#include <iostream>\nusing namespace std;\n\nint main() {\n    \n}\n';

// Leaving the Problem screen: send unsaved typing, then clear the context.
export function unloadProblem() {
  flushSaves();
  loadToken++;
  problemStore.setState({ ...initial });
}

export async function reloadAttempts() {
  const { problemId } = problemStore.getState();
  if (!problemId) return;
  try {
    const attempts = await api.get(`/api/problems/${enc(problemId)}/attempts`);
    if (problemStore.getState().problemId === problemId) problemStore.setState({ attempts, attemptsError: null });
  } catch (err) {
    problemStore.setState({ attemptsError: err.message });
  }
}

export async function startAttempt() {
  const { problemId } = problemStore.getState();
  try {
    const attempt = await api.post(`/api/problems/${enc(problemId)}/attempts`);
    problemStore.setState((s) => ({ attempts: [attempt, ...s.attempts.filter((a) => a.id !== attempt.id)] }));
    refreshReviewCount();
    return attempt;
  } catch (err) {
    if (err.status === 409) { await reloadAttempts(); return problemStore.getState().attempts.find((a) => a.status === 'open') ?? null; }
    throw err;
  }
}

// Free-text fields: debounced autosave.
export function setTextField(attemptId, field, value) {
  applyLocal(attemptId, { [field]: value });
  saver.touch(currentKey(attemptId), field, value);
}

// Structured edits are sent immediately (serialized after anything already queued).
function saveList(attemptId, field, list) {
  applyLocal(attemptId, { [field]: list });
  return saver.save(currentKey(attemptId), { [field]: list });
}

const listOf = (attemptId, field) => attemptById(attemptId)?.[field] ?? [];

export const addWrongPath = (attemptId, wrongPath) => saveList(attemptId, 'wrongPaths', [...listOf(attemptId, 'wrongPaths'), newWrongPath(wrongPath)]);
export const editWrongPathAt = (attemptId, index, changes) => saveList(attemptId, 'wrongPaths', editWrongPath(listOf(attemptId, 'wrongPaths'), index, changes));
export const deleteWrongPathAt = (attemptId, index) => saveList(attemptId, 'wrongPaths', removeAt(listOf(attemptId, 'wrongPaths'), index));
export const addAlternative = (attemptId, description) => saveList(attemptId, 'alternativeSolutions', [...listOf(attemptId, 'alternativeSolutions'), { description }]);
export const editAlternativeAt = (attemptId, index, description) => saveList(attemptId, 'alternativeSolutions', editAlternative(listOf(attemptId, 'alternativeSolutions'), index, description));
export const deleteAlternativeAt = (attemptId, index) => saveList(attemptId, 'alternativeSolutions', removeAt(listOf(attemptId, 'alternativeSolutions'), index));

// Closes an open Attempt after saving pending typing. `extra` carries { outcome } for Fresh Attempts.
export async function closeAttempt(attemptId, extra = {}) {
  if (!(await flushSaves())) return false;
  const ok = await saver.save(currentKey(attemptId), { status: 'closed', ...extra });
  if (!ok) return false;
  await reloadAttempts();
  refreshReviewCount();
  return true;
}

// "Capture as Wrong Path" (ticket #39) and the legacy runner call this: opens a draft in the notebook.
export function startWrongPathDraft(draft) {
  problemStore.setState({ wrongPathDraft: { id: Date.now(), ...draft } });
}
export const clearWrongPathDraft = () => problemStore.setState({ wrongPathDraft: null });

export const requestFirstIdeaFocus = () => problemStore.setState((s) => ({ firstIdeaFocus: s.firstIdeaFocus + 1 }));

export const setTool = (patch) => problemStore.setState((s) => ({ tool: { ...s.tool, ...patch } }));

// ---- derived read-only context ----

const cache = new WeakMap();
function derive(state) {
  let ctx = cache.get(state);
  if (ctx) return ctx;
  const attempt = state.attempts.find((a) => a.status === 'open') ?? null;
  ctx = {
    status: state.status,
    error: state.error,
    problemId: state.problemId,
    problem: state.problem,
    kind: state.problem?.kind ?? null,
    fresh: state.problem?.fresh === true,
    attempt,
    attempts: state.attempts,
    pastAttempts: state.attempts.filter((a) => a.status !== 'open'),
    attemptsError: state.attemptsError,
    firstIdeaWritten: Boolean(attempt?.firstIdea?.trim()),
    gate: unlockChecklist(state.attempts),
    askMode: deriveAskMode(state.attempts),
    save: state.save,
    lightAttemptId: state.lightAttemptId,
  };
  cache.set(state, ctx);
  return ctx;
}

export const getProblemContext = () => derive(problemStore.getState());
export const useProblemContext = () => useStore(problemStore, derive);

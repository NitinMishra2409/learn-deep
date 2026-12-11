import { api, ApiError } from '../lib/api.js';
import { createStore } from '../lib/store.js';
import { flushSaves } from './problemStore.js';

// The Ask Drawer's state. Lives at module level (like the Session and theme stores) so an open
// drawer, the chosen Context Tab, unsent drafts and each context's exchange log survive route
// changes. Contexts: 'general' (problemId: null) or a Problem id.
//
//   contexts[key] = { status 'idle'|'loading'|'ready'|'error', enabled, exchanges, pending, error }
//   drafts[key]   = unsent question text
//   contexts[key].animation = the latest Animation result: { title, block, steps } or { message }
//   contexts[key].animationRequest = the request behind it, resent by Regenerate
//
// The server owns the rules (First Idea gate, hint-only vs full, history); this store only
// calls GET/POST /api/ask. The Mode Pill is derived in AskDrawer from useProblemContext().
export const GENERAL = 'general';

export const askStore = createStore({
  open: false,
  tab: 'problem', // 'problem' | 'general'; the drawer falls back to General Ask outside a Problem
  contexts: {},
  drafts: {},
  view: 'ask', // 'ask' | 'animate'
});

const patchContext = (key, patch) => askStore.setState((s) => ({
  contexts: { ...s.contexts, [key]: { status: 'idle', enabled: true, exchanges: [], pending: null, error: null, ...s.contexts[key], ...patch } },
}));

export const setAskOpen = (open) => askStore.setState({ open });
export const toggleAsk = () => setAskOpen(!askStore.getState().open);
export const setAskTab = (tab) => askStore.setState({ tab });
export const setAskView = (view) => askStore.setState({ view });
export const setAskDraft = (key, text) => askStore.setState((s) => ({ drafts: { ...s.drafts, [key]: text } }));

const queryFor = (key) => (key === GENERAL ? '' : `?problemId=${encodeURIComponent(key)}`);

export async function loadAsk(key) {
  const had = askStore.getState().contexts[key]?.status === 'ready';
  if (!had) patchContext(key, { status: 'loading', error: null });
  try {
    const { enabled, voice, animate, exchanges } = await api.get(`/api/ask${queryFor(key)}`);
    patchContext(key, { status: 'ready', enabled, voice, animate, exchanges, error: null });
  } catch (err) {
    patchContext(key, { status: had ? 'ready' : 'error', error: err.message });
  }
}

export async function sendAsk(key, question) {
  patchContext(key, { pending: question, error: null });
  try {
    // The server judges the saved Attempt: make sure a just-typed First Idea has reached it.
    if (key !== GENERAL) await flushSaves();
    const res = await api.post('/api/ask', { question, problemId: key === GENERAL ? null : key });
    if (res.enabled === false) {
      patchContext(key, { pending: null, enabled: false });
      return false;
    }
    askStore.setState((s) => ({ drafts: { ...s.drafts, [key]: '' } }));
    patchContext(key, { pending: null, exchanges: [...(askStore.getState().contexts[key]?.exchanges ?? []), res.exchange] });
    return true;
  } catch (err) {
    patchContext(key, { pending: null, error: err instanceof ApiError ? err.message : 'Ask failed. Please try again.' });
    return false;
  }
}

// Animation mode: the server saves each Animation and replays it; regenerate asks the model for a new one.
export async function sendAnimate(key, request, { regenerate = false } = {}) {
  patchContext(key, { pending: request, error: null });
  try {
    const res = await api.post('/api/ask/animate', { request, problemId: key === GENERAL ? null : key, regenerate });
    if (res.enabled === false) {
      patchContext(key, { pending: null, animate: false });
      return;
    }
    askStore.setState((s) => ({ drafts: { ...s.drafts, [key]: '' } }));
    patchContext(key, { pending: null, animation: res.animation ?? { message: res.message }, animationRequest: request });
  } catch (err) {
    patchContext(key, { pending: null, error: err instanceof ApiError ? err.message : 'Animation failed. Please try again.' });
  }
}

// Voice input: send a recording to the server (which calls Deepgram) and append the text to the draft,
// so the learner can check and edit it before sending.
export async function transcribeAsk(key, audio) {
  let res;
  try {
    res = await fetch('/api/ask/transcribe', { method: 'POST', headers: { 'Content-Type': audio.type }, body: audio });
  } catch {
    throw new ApiError(0, { error: 'Could not reach the server. Is it running?' });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  const text = data?.transcript?.trim();
  if (!text) return;
  const draft = askStore.getState().drafts[key] ?? '';
  setAskDraft(key, draft ? `${draft.trimEnd()} ${text}` : text);
}

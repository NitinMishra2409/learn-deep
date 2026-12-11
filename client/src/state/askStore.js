import { api, ApiError } from '../lib/api.js';
import { createStore } from '../lib/store.js';
import { flushSaves } from './problemStore.js';

// The Ask Drawer's state. Lives at module level (like the Session and theme stores) so an open
// drawer, the chosen Context Tab, unsent drafts and each context's exchange log survive route
// changes. Contexts: 'general' (problemId: null) or a Problem id.
//
//   contexts[key] = { status 'idle'|'loading'|'ready'|'error', enabled, exchanges, pending, error }
//   drafts[key]   = unsent question text
//
// The server owns the rules (First Idea gate, hint-only vs full, history); this store only
// calls GET/POST /api/ask. The Mode Pill is derived in AskDrawer from useProblemContext().
export const GENERAL = 'general';

export const askStore = createStore({
  open: false,
  tab: 'problem', // 'problem' | 'general'; the drawer falls back to General Ask outside a Problem
  contexts: {},
  drafts: {},
  setupOpen: false, // the Ask setup dialog (provider + keys)
});

const patchContext = (key, patch) => askStore.setState((s) => ({
  contexts: { ...s.contexts, [key]: { status: 'idle', enabled: true, exchanges: [], pending: null, error: null, ...s.contexts[key], ...patch } },
}));

export const setAskOpen = (open) => askStore.setState({ open });
export const toggleAsk = () => setAskOpen(!askStore.getState().open);
export const setAskTab = (tab) => askStore.setState({ tab });
export const setAskDraft = (key, text) => askStore.setState((s) => ({ drafts: { ...s.drafts, [key]: text } }));

const queryFor = (key) => (key === GENERAL ? '' : `?problemId=${encodeURIComponent(key)}`);

export async function loadAsk(key) {
  const had = askStore.getState().contexts[key]?.status === 'ready';
  if (!had) patchContext(key, { status: 'loading', error: null });
  try {
    const { enabled, voice, exchanges } = await api.get(`/api/ask${queryFor(key)}`);
    patchContext(key, { status: 'ready', enabled, voice, exchanges, error: null });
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

// Ask setup: the server keeps keys in .env and only reports whether they are set.
export const openAskSetup = () => askStore.setState({ setupOpen: true });

export async function loadAskSetup() {
  const { hasKey, skipped } = await api.get('/api/ask/settings');
  if (!hasKey && !skipped) openAskSetup();
}

// `settings` is { provider, key, deepgramKey? } or { skip: true }. Throws ApiError for bad keys.
export async function saveAskSetup(settings) {
  await api.post('/api/ask/settings', settings);
  askStore.setState({ setupOpen: false });
  Object.keys(askStore.getState().contexts).forEach(loadAsk);
}

// Skipping never blocks the learner: if the server can't remember it, the dialog just returns next launch.
export const skipAskSetup = () => saveAskSetup({ skip: true }).catch(() => askStore.setState({ setupOpen: false }));

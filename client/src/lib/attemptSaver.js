// Serialized autosave for Attempts.
//
//   - Text fields (First Idea, Working approach) are debounced: `touch()` records the newest value
//     and sends it 500 ms after the last keystroke.
//   - `save()` (structured edits, closing) is sent right away, together with any pending text.
//   - Requests run strictly one at a time, in order, so the file always ends with the latest text.
//   - `flush()` sends whatever is pending now (tab hidden, route change) and resolves once the
//     queue is drained: true when everything is saved, false if a request failed.
//   - A failed request keeps its fields pending; `flush()` (the Retry button) sends them again.
//
// Pure of React and fetch: `send(attemptId, fields) -> Promise<savedAttempt>` is injected.
//   status: 'idle' | 'saving' | 'saved' | 'error'

export function createAttemptSaver({ send, onChange = () => {}, onSaved = () => {}, delay = 500, timers = { setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a) } }) {
  const pending = new Map(); // attemptId -> { field: value } not yet sent
  let timer = null;
  let chain = Promise.resolve(true);
  let inflight = 0;
  let state = { status: 'idle', error: null };

  const set = (next) => { state = next; onChange(state); };

  function enqueue(attemptId) {
    const fields = pending.get(attemptId);
    if (!fields) return;
    pending.delete(attemptId);
    inflight++;
    set({ status: 'saving', error: null });
    chain = chain.then(async () => {
      try {
        const saved = await send(attemptId, fields);
        onSaved(attemptId, saved, fields);
        inflight--;
        if (!inflight && !timer) {
          // An older failed request may still hold fields: stay in error until they are sent.
          set(pending.size ? { status: 'error', error: state.error ?? 'Could not save' } : { status: 'saved', error: null });
        }
        return true;
      } catch (err) {
        // Put the fields back unless newer values arrived meanwhile.
        pending.set(attemptId, { ...fields, ...pending.get(attemptId) });
        inflight--;
        set({ status: 'error', error: err?.message ?? 'Could not save' });
        return false;
      }
    });
  }

  function sendAll() {
    clearTimer();
    for (const attemptId of [...pending.keys()]) enqueue(attemptId);
  }

  function clearTimer() {
    if (timer) timers.clearTimeout(timer);
    timer = null;
  }

  return {
    get state() { return state; },
    pendingFor: (attemptId) => ({ ...pending.get(attemptId) }),
    hasPending: () => pending.size > 0 || inflight > 0 || timer !== null,
    // Record the newest value of a text field and (re)start the debounce.
    touch(attemptId, field, value) {
      pending.set(attemptId, { ...pending.get(attemptId), [field]: value });
      set({ status: 'saving', error: null });
      clearTimer();
      timer = timers.setTimeout(() => { timer = null; sendAll(); }, delay);
    },
    // Send `fields` now (plus pending text for the same Attempt).
    save(attemptId, fields) {
      pending.set(attemptId, { ...pending.get(attemptId), ...fields });
      sendAll();
      return chain;
    },
    // Send everything pending and wait for the queue. Resolves true when all is saved.
    async flush() {
      sendAll();
      let ok = await chain;
      // A failed earlier request leaves pending fields; flush() is also the retry.
      while (ok && (pending.size || inflight)) { sendAll(); ok = await chain; }
      return ok && !pending.size && state.status !== 'error';
    },
    dispose() { clearTimer(); },
  };
}

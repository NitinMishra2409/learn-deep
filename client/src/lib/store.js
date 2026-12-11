import { useSyncExternalStore } from 'react';

// A tiny external store: module-level state that outlives route changes, so things
// like the Session timer stay put while screens mount and unmount.
//
//   const store = createStore({ count: 0 });
//   store.setState({ count: 1 });          // shallow merge, notifies subscribers
//   const count = useStore(store, (s) => s.count);
export function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    getState: () => state,
    setState(patch) {
      state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useStore(store, selector = (s) => s) {
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()));
}

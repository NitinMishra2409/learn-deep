import { createStore } from './store.js';

// Theme: Warm Obsidian (dark, default) or Warm Paper (light). The choice is kept in
// localStorage and mirrored on <html data-theme>; client/index.html applies it before
// first paint. Colour roles for each theme live in styles/index.css.
const KEY = 'learn-deep-theme';

function read() {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export const themeStore = createStore({ theme: read() });

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch { /* private mode: the choice just lasts for this page */ }
  themeStore.setState({ theme });
}

export function toggleTheme() {
  setTheme(themeStore.getState().theme === 'dark' ? 'light' : 'dark');
}

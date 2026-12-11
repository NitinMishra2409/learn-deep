import { createStore } from '../lib/store.js';

// Open/closed state of the Command Palette (Ctrl/Cmd+K or the Top Bar button).
export const paletteStore = createStore({ open: false });

export const setPaletteOpen = (open) => paletteStore.setState({ open });
export const togglePalette = () => setPaletteOpen(!paletteStore.getState().open);

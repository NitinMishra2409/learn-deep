import { api } from '../lib/api.js';
import { createStore } from '../lib/store.js';

// Shared read-only data the shell needs on every screen: the Track catalog (breadcrumbs,
// Session Track picker) and the unreviewed-Attempts count (Top Bar badge).
//   tracks        GET /api/tracks -> tracks[] ({ id, title, weight, topics[] })
//   errors        content diagnostics from the same response (shown by the Today ticket)
//   reviewCount   GET /api/review -> count of unreviewed Attempts
export const catalogStore = createStore({ tracks: [], errors: [], reviewCount: 0, loaded: false });

export async function refreshCatalog() {
  try {
    const { tracks, errors } = await api.get('/api/tracks');
    catalogStore.setState({ tracks, errors: errors ?? [], loaded: true });
  } catch (err) {
    console.error(err);
  }
}

export async function refreshReviewCount() {
  try {
    const { count } = await api.get('/api/review');
    catalogStore.setState({ reviewCount: count });
  } catch (err) {
    console.error(err);
  }
}

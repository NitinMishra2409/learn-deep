import { api } from '../lib/api.js';
import { createStore } from '../lib/store.js';

// Shared read-only data the shell needs on every screen: the Track catalog (breadcrumbs,
// Session Track picker) and the unreviewed-Attempts count (Top Bar badge).
//   tracks        GET /api/tracks -> tracks[] ({ id, title, weight, topics[] })
//   errors        content diagnostics from the same response (shown by the Today ticket)
//   reviewCount   GET /api/review -> count of unreviewed Attempts
//   followUpCount GET /api/review?detail=1 -> Tutor Notes items not yet reviewed (pending follow-ups)
export const catalogStore = createStore({ tracks: [], errors: [], reviewCount: 0, followUpCount: 0, loaded: false });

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
    const { count, tutorNotesItems = [] } = await api.get('/api/review?detail=1');
    catalogStore.setState({ reviewCount: count, followUpCount: tutorNotesItems.filter((n) => !n.reviewed).length });
  } catch (err) {
    console.error(err);
  }
}

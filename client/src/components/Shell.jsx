import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import { TopBar } from './TopBar.jsx';
import { AskDrawer } from './ask/AskDrawer.jsx';
import { AskSetup } from './ask/AskSetup.jsx';
import { CommandPalette } from './palette/CommandPalette.jsx';
import { CrumbsProvider } from './crumbs.jsx';
import { refreshCatalog, refreshReviewCount } from '../state/catalogStore.js';
import { refreshSession } from '../state/sessionStore.js';
import { loadAskSetup } from '../state/askStore.js';

// The app frame: Top Bar above whatever route is active. Routes render in <Outlet/>.
export function Shell() {
  const location = useLocation();

  // Recover Session, Track catalog and Review badge from the server on first load...
  useEffect(() => {
    refreshSession();
    refreshCatalog();
    loadAskSetup().catch(() => {}); // Ask stays off; the drawer still offers Add keys.
  }, []);

  // ...keep the Review badge fresh as the learner moves around...
  useEffect(() => {
    refreshReviewCount();
  }, [location.pathname]);

  // ...and re-sync when the tab regains attention (another tab may have started or finished a Session).
  useEffect(() => {
    const resync = () => {
      if (document.visibilityState === 'hidden') return;
      refreshSession();
      refreshReviewCount();
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
    };
  }, []);

  return (
    <CrumbsProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-raised focus:px-3 focus:py-2">Skip to content</a>
      <TopBar />
      <Outlet />
      <AskDrawer />
      <AskSetup />
      <CommandPalette />
    </CrumbsProvider>
  );
}

import { createContext, useContext, useEffect, useMemo, useState } from 'react';

// Context breadcrumbs for the Top Bar. A screen declares where it is:
//
//   useCrumbs([{ label: 'Today', to: '/' }, { label: track.title }]);
//
// `to` is an in-app path (the router adds the base). The last crumb is the current page.
// Crumbs reset when the screen unmounts.
const CrumbsContext = createContext({ crumbs: [], setCrumbs: () => {} });

export function CrumbsProvider({ children }) {
  const [crumbs, setCrumbs] = useState([]);
  const value = useMemo(() => ({ crumbs, setCrumbs }), [crumbs]);
  return <CrumbsContext.Provider value={value}>{children}</CrumbsContext.Provider>;
}

export function useCurrentCrumbs() {
  return useContext(CrumbsContext).crumbs;
}

export function useCrumbs(items) {
  const { setCrumbs } = useContext(CrumbsContext);
  const key = JSON.stringify(items);
  useEffect(() => {
    setCrumbs(JSON.parse(key));
    return () => setCrumbs([]);
  }, [key, setCrumbs]);
}

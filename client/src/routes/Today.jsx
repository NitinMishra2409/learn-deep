import { useCrumbs } from '../components/crumbs.jsx';
import { catalogStore } from '../state/catalogStore.js';
import { sessionStore } from '../state/sessionStore.js';
import { useStore } from '../lib/store.js';
import { appBase } from '../lib/base.js';
import { ComingSoon, Page, PageHeader } from '../ui/index.jsx';

// Placeholder: the Today launchpad (Up Next hero, Attention Strip, Track cards) replaces this.
export default function Today() {
  useCrumbs([{ label: 'Today' }]);
  const suggested = useStore(sessionStore, (s) => s.suggested);
  const tracks = useStore(catalogStore, (s) => s.tracks);
  const names = suggested.map((id) => tracks.find((t) => t.id === id)?.title ?? id);
  return (
    <Page>
      <PageHeader eyebrow="Learn Deep" title="Today">
        {names.length ? `Today's suggested Track: ${names.join(' + ')}.` : 'Pick a Track and start a Session from the top bar.'}
      </PageHeader>
      <ComingSoon owner="the Today launchpad">
        The launchpad with your Up Next card and Track overview arrives with the Today screen.
        {appBase() && <> The classic home page is still at <a className="underline" href="/">/</a>.</>}
      </ComingSoon>
    </Page>
  );
}

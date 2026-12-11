import { useEffect } from 'react';
import { useCrumbs } from '../components/crumbs.jsx';
import { AttentionStrip } from '../components/today/AttentionStrip.jsx';
import { DiagnosticBanner } from '../components/today/Diagnostics.jsx';
import { LightFocusDrawer, LightSessionCard } from '../components/today/LightSession.jsx';
import { TrackCards } from '../components/today/TrackCards.jsx';
import { UpNextHero } from '../components/today/UpNextHero.jsx';
import { activityStore, refreshActivity } from '../state/activityStore.js';
import { catalogStore } from '../state/catalogStore.js';
import { sessionStore } from '../state/sessionStore.js';
import { useStore } from '../lib/store.js';
import { Page, PageHeader } from '../ui/index.jsx';

// The Today launchpad: Up Next hero + Light Session, a conditional Attention Strip, and
// four-Track cards. Data: catalogStore (Tracks), activityStore (progress + learner activity).
export default function Today() {
  useCrumbs([{ label: 'Today' }]);
  const { tracks, errors, loaded } = useStore(catalogStore);
  const activity = useStore(activityStore);
  const { week, weekday, suggested, status } = useStore(sessionStore);

  useEffect(() => {
    refreshActivity();
    const resync = () => { if (document.visibilityState !== 'hidden') refreshActivity(); };
    document.addEventListener('visibilitychange', resync);
    return () => document.removeEventListener('visibilitychange', resync);
  }, []);

  const ready = loaded && activity.status === 'ready' && status === 'ready';
  return (
    <Page wide className="space-y-6">
      <PageHeader eyebrow="Learn Deep" title="Today">
        {suggested.length && loaded
          ? `Suggested focus: ${suggested.map((id) => tracks.find((t) => t.id === id)?.title ?? id).join(' + ')}.`
          : 'Pick a Track and start a Session.'}
      </PageHeader>
      <DiagnosticBanner errors={errors} />
      {activity.status === 'error' && <p role="alert" className="text-gap">Could not load your learning activity. Is the server running?</p>}
      {!ready && activity.status !== 'error' && <p role="status" className="text-fg-muted">Loading your launchpad…</p>}
      {ready && (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <UpNextHero tracks={tracks} topics={activity.topics} activity={activity} />
            <LightSessionCard />
          </div>
          <AttentionStrip tracks={tracks} attention={activity.attention} />
          <TrackCards tracks={tracks} topics={activity.topics} week={week} weekday={weekday} suggested={suggested} />
        </>
      )}
      <LightFocusDrawer />
    </Page>
  );
}

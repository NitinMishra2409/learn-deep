import { Link, useParams } from 'react-router';
import { useCrumbs } from '../components/crumbs.jsx';
import { catalogStore } from '../state/catalogStore.js';
import { useStore } from '../lib/store.js';
import { ComingSoon, Page, PageHeader } from '../ui/index.jsx';

// Placeholder: the Track curriculum roadmap replaces this. `:trackId` is a Track folder name.
export default function Track() {
  const { trackId } = useParams();
  const { tracks, loaded } = useStore(catalogStore);
  const track = tracks.find((t) => t.id === trackId);
  useCrumbs([{ label: 'Today', to: '/' }, { label: track?.title ?? trackId }]);

  if (loaded && !track) {
    return (
      <Page>
        <PageHeader title="Track not found">There is no Track called “{trackId}”.</PageHeader>
        <Link to="/" className="underline">Back to Today</Link>
      </Page>
    );
  }
  return (
    <Page>
      <PageHeader eyebrow="Track" title={track?.title ?? '…'}>
        {track ? `${track.topics.length} Topics` : undefined}
      </PageHeader>
      <ComingSoon owner="the Track roadmap">The Topic roadmap for this Track arrives with the Track screen.</ComingSoon>
    </Page>
  );
}

import { useCrumbs } from '../components/crumbs.jsx';
import { catalogStore } from '../state/catalogStore.js';
import { useStore } from '../lib/store.js';
import { ComingSoon, Page, PageHeader } from '../ui/index.jsx';

// Placeholder: the Review Hub (Tutor Notes, pending Review queue, copy-prompt) replaces this.
export default function Review() {
  useCrumbs([{ label: 'Today', to: '/' }, { label: 'Review' }]);
  const count = useStore(catalogStore, (s) => s.reviewCount);
  return (
    <Page>
      <PageHeader eyebrow="Review" title="Review Hub">{count} Attempts not yet reviewed.</PageHeader>
      <ComingSoon owner="the Review Hub">Tutor Notes and the Review queue arrive with the Review screen.</ComingSoon>
    </Page>
  );
}

import { useSearchParams } from 'react-router';
import { useCrumbs } from '../components/crumbs.jsx';
import { appBase } from '../lib/base.js';
import { ComingSoon, Page, PageHeader } from '../ui/index.jsx';

// Placeholder: the Problem Workspace replaces this. The route is `/problem?id=<problemId>`
// plus optional query such as `lightAttempt=<attemptId>`; the router preserves all of it.
export default function Problem() {
  const [params] = useSearchParams();
  const id = params.get('id');
  useCrumbs([{ label: 'Today', to: '/' }, { label: id ? `Problem · ${id}` : 'Problem' }]);
  // While the legacy page exists (SPA under a base), offer it as a full-page link.
  const classic = appBase() && id ? `/problem?${params.toString()}` : null;
  return (
    <Page>
      <PageHeader eyebrow="Problem" title={id ?? 'No Problem selected'} />
      <ComingSoon owner="the Problem workspace">
        The adaptive workspace arrives with the Problem screen.
        {classic && <> Until then, <a className="underline" href={classic}>open this Problem in the classic page</a>.</>}
      </ComingSoon>
    </Page>
  );
}

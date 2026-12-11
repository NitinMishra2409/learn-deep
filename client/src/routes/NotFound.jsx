import { Link } from 'react-router';
import { useCrumbs } from '../components/crumbs.jsx';
import { Page, PageHeader } from '../ui/index.jsx';

export default function NotFound() {
  useCrumbs([{ label: 'Today', to: '/' }, { label: 'Not found' }]);
  return (
    <Page>
      <PageHeader title="Page not found">That address does not match any screen.</PageHeader>
      <Link to="/" className="underline">Back to Today</Link>
    </Page>
  );
}

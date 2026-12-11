import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useCrumbs } from '../components/crumbs.jsx';
import { Workspace } from '../components/problem/Workspace.jsx';
import { topicPath } from '../lib/roadmap.js';
import { findProblem } from '../lib/launchpad.js';
import { useStore } from '../lib/store.js';
import { catalogStore } from '../state/catalogStore.js';
import { loadProblem, unloadProblem, useProblemContext } from '../state/problemStore.js';
import { Page, PageHeader, Panel } from '../ui/index.jsx';

// `/problem?id=<problemId>` (+ `&lightAttempt=<attemptId>` for Light Session Wrong-Path Mode).
// The Adaptive Problem Workspace lives in components/problem/; its data in state/problemStore.js.
export default function Problem() {
  const [params] = useSearchParams();
  const id = params.get('id');
  const lightAttempt = params.get('lightAttempt');
  const { tracks } = useStore(catalogStore);
  const ctx = useProblemContext();

  // Load on arrival / when the Problem changes; leaving (or switching) sends unsaved typing first.
  useEffect(() => {
    if (!id) return undefined;
    loadProblem(id, { lightAttemptId: lightAttempt });
    return () => unloadProblem();
  }, [id, lightAttempt]);

  const found = id ? findProblem(tracks, id) : null;
  useCrumbs([
    { label: 'Today', to: '/' },
    ...(found ? [{ label: found.track.title, to: topicPath(found.track.id, found.topic.id) }] : []),
    { label: ctx.problem?.title ?? found?.problem?.title ?? 'Problem' },
  ]);

  useEffect(() => {
    if (ctx.problem?.title) document.title = `${ctx.problem.title} · Learn Deep`;
  }, [ctx.problem?.title]);

  if (!id) {
    return (
      <Page>
        <PageHeader eyebrow="Problem" title="No Problem selected" />
        <p className="text-fg-muted">Pick a Problem from <Link to="/" className="underline">Today</Link> or a Track.</p>
      </Page>
    );
  }
  if (ctx.status === 'error') {
    return (
      <Page>
        <PageHeader eyebrow="Problem" title="This Problem is not available" />
        <Panel tone="gap" role="alert" className="text-sm">
          <p>{ctx.error}</p>
          <p className="mt-2"><Link to="/" className="underline">Back to Today</Link></p>
        </Panel>
      </Page>
    );
  }
  if (ctx.status !== 'ready' || ctx.problemId !== id) {
    return <Page><p className="text-fg-muted" role="status">Loading Problem…</p></Page>;
  }
  return <Workspace />;
}

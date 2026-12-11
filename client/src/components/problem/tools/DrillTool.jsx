import { useState } from 'react';
import { Button } from '../../../ui/index.jsx';
import { api } from '../../../lib/api.js';
import { useProblemContext } from '../../../state/problemStore.js';
import { CopyButton } from '../bits.jsx';

// drill Problems: a disposable practice folder (POST /api/problems/:id/practice).
// PLACEHOLDER-GRADE; ticket #40 turns this into the sandbox card (seeded files list etc).
export default function DrillTool() {
  const { problemId } = useProblemContext();
  const [state, setState] = useState({ status: 'idle' });
  return (
    <div className="space-y-3">
      <p className="text-sm text-fg-muted">Practise in a throwaway folder, never in a real repository.</p>
      <Button
        variant="primary"
        disabled={state.status === 'busy'}
        onClick={async () => {
          setState({ status: 'busy' });
          try {
            setState({ status: 'done', created: await api.post(`/api/problems/${encodeURIComponent(problemId)}/practice`) });
          } catch (err) {
            setState({ status: 'error', message: err.message });
          }
        }}
      >
        Create fresh practice folder
      </Button>
      {state.status === 'busy' && <p className="text-sm text-fg-muted">Creating practice folder…</p>}
      {state.status === 'error' && <p className="text-sm text-fail" role="alert">{state.message}</p>}
      {state.status === 'done' && (
        <div className="space-y-1.5 text-sm" aria-label="Practice folder">
          <p>Folder ready: <code className="break-all">{state.created.path}</code></p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-raised px-2 py-1">cd "{state.created.path}"</code>
            <CopyButton text={`cd "${state.created.path}"`} label="Copy cd command" />
          </div>
          {state.created.gitInit && <p className="text-fg-muted">Initialized as a fresh git repository.</p>}
        </div>
      )}
      <p className="text-sm text-fg-muted">
        Need a remote, pull requests or collaboration? See{' '}
        <a href="/gitea/README.md" target="_blank" rel="noopener noreferrer" className="underline">gitea/README.md</a> for the local Gitea setup.
      </p>
    </div>
  );
}

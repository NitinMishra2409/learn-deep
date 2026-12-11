import { GitBranch, FileText } from 'lucide-react';
import { Button, Panel } from '../../../ui/index.jsx';
import { api } from '../../../lib/api.js';
import { useStore } from '../../../lib/store.js';
import { problemStore, setTool, useProblemContext } from '../../../state/problemStore.js';
import { CopyButton } from '../bits.jsx';

// drill Problems: Disposable Sandbox Card (POST /api/problems/:id/practice).
// The created folder lives in the store's `tool.practice`, so it survives tab/layout switches.
export default function DrillTool() {
  const { problemId } = useProblemContext();
  const tool = useStore(problemStore, (s) => s.tool);
  const practice = tool.practice ?? { status: 'idle' };
  const create = async () => {
    setTool({ practice: { status: 'busy' } });
    try {
      const created = await api.post(`/api/problems/${encodeURIComponent(problemId)}/practice`);
      setTool({ practice: { status: 'done', created } });
    } catch (err) {
      setTool({ practice: { status: 'error', message: err.message } });
    }
  };
  const created = practice.status === 'done' ? practice.created : null;
  const cd = created ? `cd "${created.path}"` : '';
  return (
    <Panel as="div" aria-label="Disposable Sandbox Card" className="space-y-3">
      <p className="text-sm text-fg-muted">Practise in a throwaway folder under <code>practice/</code>, never in a real repository. Every click makes a brand-new folder.</p>
      <Button variant="primary" disabled={practice.status === 'busy'} onClick={create}>
        {created ? 'Create another fresh practice folder' : 'Create fresh practice folder'}
      </Button>
      <p role="status" className="text-sm text-fg-muted">{practice.status === 'busy' ? 'Creating practice folder…' : ''}</p>
      {practice.status === 'error' && <p className="text-sm text-fail" role="alert">Could not create the folder: {practice.message}</p>}
      {created && (
        <div className="space-y-2 text-sm" role="group" aria-label="Practice folder">
          <p>Folder ready: <code className="break-all">{created.path}</code></p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded bg-raised px-2 py-1" data-testid="cd-command">{cd}</code>
            <CopyButton text={cd} label="Copy cd command" />
          </div>
          <p className="flex items-center gap-1.5 text-fg-muted">
            <GitBranch aria-hidden size={14} />
            {created.gitInit ? 'git init has been run: this folder is a fresh git repository.' : 'Not a git repository: run git init yourself if the drill needs one.'}
          </p>
          <div>
            <p className="flex items-center gap-1.5 text-fg-muted"><FileText aria-hidden size={14} />{created.files?.length ? 'Seeded files:' : 'No files seeded: the folder starts empty.'}</p>
            {created.files?.length > 0 && (
              <ul aria-label="Seeded files" className="mt-1 list-none space-y-0.5 pl-5">
                {created.files.map((f) => <li key={f}><code>{f}</code></li>)}
              </ul>
            )}
          </div>
        </div>
      )}
      <p className="text-sm text-fg-muted">
        Need a remote, pull requests or collaboration? See{' '}
        <a href="/gitea/README.md" target="_blank" rel="noopener noreferrer" className="underline">gitea/README.md</a> for the local Gitea setup.
      </p>
    </Panel>
  );
}

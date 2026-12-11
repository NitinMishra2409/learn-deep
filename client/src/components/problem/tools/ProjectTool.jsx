import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button, Panel } from '../../../ui/index.jsx';
import { api } from '../../../lib/api.js';
import { mergeAttempt, useProblemContext } from '../../../state/problemStore.js';
import { cx, fieldClass } from '../bits.jsx';
import { NeedsAttempt, safeGitHubUrl } from './shared.jsx';

// Mirrors the server rule in src/project-drill.js so mistakes are caught before the round trip.
const GITHUB_REPO = /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)\/([A-Za-z0-9._-]+)$/;
export function checkRepoUrl(value) {
  const url = value.trim();
  if (!url) return 'Paste the link to your public GitHub repository.';
  const m = url.match(GITHUB_REPO);
  if (!m || m[2] === '.' || m[2] === '..') return 'Use the form https://github.com/<owner>/<repo>';
  return null;
}

// project Problems: Project Repository Card (PUT /api/problems/:id/attempts/:id/repo).
export default function ProjectTool() {
  const { attempt, problemId } = useProblemContext();
  const [url, setUrl] = useState(attempt?.repoUrl ?? '');
  const [touched, setTouched] = useState(false);
  const [message, setMessage] = useState(null);
  useEffect(() => { setUrl(attempt?.repoUrl ?? ''); setTouched(false); setMessage(null); }, [attempt?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!attempt) {
    return (
      <NeedsAttempt>
        <p>Start an Attempt (in the Attempt section) to save your public GitHub repository link for Review.</p>
      </NeedsAttempt>
    );
  }
  const problem = touched ? checkRepoUrl(url) : null;
  const saved = safeGitHubUrl(attempt.repoUrl);
  return (
    <Panel as="div" aria-label="Project Repository Card" className="space-y-3">
      <form
        className="space-y-2"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setTouched(true);
          const bad = checkRepoUrl(url);
          if (bad) return setMessage({ text: bad, error: true });
          setMessage({ text: 'Saving…' });
          try {
            const result = await api.put(`/api/problems/${encodeURIComponent(problemId)}/attempts/${encodeURIComponent(attempt.id)}/repo`, { repoUrl: url.trim() });
            mergeAttempt(result);
            setUrl(result.repoUrl ?? '');
            setMessage({ text: 'Repo link saved' });
          } catch (err) {
            setMessage({ text: err.message, error: true });
          }
        }}
      >
        <label htmlFor="repo-url" className="block text-sm font-medium">Public GitHub repo</label>
        <input
          id="repo-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          className={cx(fieldClass, problem && 'border-fail')}
          placeholder="https://github.com/owner/repo"
          aria-invalid={problem ? 'true' : undefined}
          aria-describedby="repo-url-hint"
          value={url}
          onChange={(e) => { setUrl(e.target.value); setMessage(null); }}
          onBlur={() => { if (url.trim()) setTouched(true); }}
        />
        <p id="repo-url-hint" className={cx('text-xs', problem ? 'text-fail' : 'text-fg-subtle')}>
          {problem ?? 'Public repositories only: https://github.com/<owner>/<repo>. Saved on this Attempt so Review can open it.'}
        </p>
        <div className="flex items-center gap-3">
          <Button type="submit" size="sm" variant="primary">Save repo link</Button>
          <span role="status" className={cx('text-sm', message?.error ? 'text-fail' : 'text-fg-muted')}>{message?.text ?? ''}</span>
        </div>
      </form>
      {saved && (
        <p className="text-sm">
          <span className="text-fg-muted">Saved repo: </span>
          <a href={saved} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all underline">
            {saved}<ExternalLink aria-hidden size={13} />
          </a>
        </p>
      )}
    </Panel>
  );
}

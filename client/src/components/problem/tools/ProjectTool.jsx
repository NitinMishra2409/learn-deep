import { useEffect, useState } from 'react';
import { Button } from '../../../ui/index.jsx';
import { api } from '../../../lib/api.js';
import { mergeAttempt, useProblemContext } from '../../../state/problemStore.js';
import { cx, fieldClass } from '../bits.jsx';
import { NeedsAttempt, RepoLink } from './shared.jsx';

// project Problems: repository handoff (PUT /api/problems/:id/attempts/:id/repo).
// PLACEHOLDER-GRADE; ticket #40 polishes this card (keep the PUT contract).
export default function ProjectTool() {
  const { attempt, problemId } = useProblemContext();
  const [url, setUrl] = useState(attempt?.repoUrl ?? '');
  const [message, setMessage] = useState(null);
  useEffect(() => { setUrl(attempt?.repoUrl ?? ''); }, [attempt?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!attempt) {
    return (
      <NeedsAttempt>
        <p>Start an Attempt (in the Attempt section) to save your public GitHub repository link for Review.</p>
      </NeedsAttempt>
    );
  }
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setMessage({ text: 'Saving…' });
        try {
          const saved = await api.put(`/api/problems/${encodeURIComponent(problemId)}/attempts/${encodeURIComponent(attempt.id)}/repo`, { repoUrl: url.trim() });
          mergeAttempt(saved);
          setUrl(saved.repoUrl ?? '');
          setMessage({ text: 'Repo link saved' });
        } catch (err) {
          setMessage({ text: err.message, error: true });
        }
      }}
    >
      <label htmlFor="repo-url" className="block text-sm font-medium">Public GitHub repo</label>
      <input id="repo-url" type="url" className={fieldClass} placeholder="https://github.com/owner/repo" value={url} onChange={(e) => setUrl(e.target.value)} />
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm">Save repo link</Button>
        {message && <span role="status" className={cx('text-sm', message.error ? 'text-fail' : 'text-fg-muted')}>{message.text}</span>}
      </div>
      <RepoLink attempt={attempt} />
    </form>
  );
}

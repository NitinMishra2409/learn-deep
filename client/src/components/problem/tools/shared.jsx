import { Panel } from '../../../ui/index.jsx';

export const attemptPhotoUrl = (attempt, name) => `/api/problems/${encodeURIComponent(attempt.problemId)}/attempts/${encodeURIComponent(attempt.id)}/photos/${encodeURIComponent(name)}`;

// Only https://github.com/... links are ever rendered as links.
export const safeGitHubUrl = (url) => (typeof url === 'string' && /^https:\/\/github\.com\//.test(url) ? url : null);

export function RepoLink({ attempt }) {
  const url = safeGitHubUrl(attempt.repoUrl);
  if (!url) return null;
  return (
    <p className="text-sm">
      <span className="text-fg-muted">GitHub repo: </span>
      <a href={url} target="_blank" rel="noopener noreferrer" className="break-all underline">{url}</a>
    </p>
  );
}

// Shown by a tool that needs an open Attempt (repo link, photos, runs recorded on the Attempt).
export function NeedsAttempt({ children }) {
  return <Panel className="border-dashed text-sm text-fg-muted">{children}</Panel>;
}

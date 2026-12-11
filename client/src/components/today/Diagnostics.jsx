import { TriangleAlert } from 'lucide-react';

// Non-blocking, collapsed-by-default banner for content files the loader skipped.
export function DiagnosticBanner({ errors }) {
  if (!errors.length) return null;
  return (
    <details className="rounded-lg border border-gap/40 bg-gap-soft px-4 py-2 text-sm">
      <summary className="flex cursor-pointer items-center gap-2 text-gap">
        <TriangleAlert aria-hidden size={15} className="shrink-0" />
        {errors.length} content {errors.length === 1 ? 'file was' : 'files were'} skipped. Valid Tracks still work.
      </summary>
      <ul className="mt-2 space-y-1 font-mono text-xs text-fg-muted">
        {errors.map((error) => <li key={error}>{error}</li>)}
      </ul>
    </details>
  );
}

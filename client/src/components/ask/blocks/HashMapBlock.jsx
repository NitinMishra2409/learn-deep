// Block "hash-map" (see src/blocks/hash-map.js for its step state).
// One row per bucket: its index, then its chain of entries.
export function HashMapBlock({ step }) {
  const highlighted = new Set(step.highlight);
  return (
    <ol aria-label="Hash map" className="space-y-1">
      {step.buckets.map((bucket, i) => (
        <li key={i} aria-label={`Bucket ${i}: ${bucket.length ? bucket.join(', ') : 'empty'}${highlighted.has(i) ? ', highlighted' : ''}`} className="flex items-center gap-1.5">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border font-mono text-xs transition-colors duration-300 ${highlighted.has(i) ? 'border-accent bg-accent/20' : 'border-line-strong bg-raised'}`}>
            {i}
          </span>
          {bucket.map((entry, j) => (
            <span key={j} className="rounded-md border border-line-strong bg-raised px-2 py-1 font-mono text-xs">{entry}</span>
          ))}
        </li>
      ))}
    </ol>
  );
}

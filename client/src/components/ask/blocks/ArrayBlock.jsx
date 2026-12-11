// Block "array" (see src/blocks/array.js for its step state).
// Cells with their values and indexes; pointer names sit under the cell they point at.
export function ArrayBlock({ step }) {
  const highlighted = new Set(step.highlight);
  const names = (i) => Object.entries(step.pointers).filter(([, index]) => index === i).map(([name]) => name);
  return (
    <ol aria-label="Array" className="flex flex-wrap gap-1.5">
      {step.array.map((value, i) => (
        <li key={i} aria-label={`Index ${i}: ${value}${highlighted.has(i) ? ', highlighted' : ''}${names(i).length ? `, ${names(i).join(', ')}` : ''}`} className="flex w-10 flex-col items-center">
          <span className="text-[10px] text-fg-subtle">{i}</span>
          <span className={`flex h-10 w-10 items-center justify-center rounded-md border font-mono text-sm transition-colors duration-300 ${highlighted.has(i) ? 'border-accent bg-accent/20' : 'border-line-strong bg-raised'}`}>
            {value}
          </span>
          <span className="mt-1 min-h-4 text-center font-mono text-[11px] leading-tight text-accent">{names(i).join(' ')}</span>
        </li>
      ))}
    </ol>
  );
}

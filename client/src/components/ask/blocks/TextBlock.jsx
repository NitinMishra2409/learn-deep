// Block "text" (see src/blocks/text.js for its step state).
// Lines of working, one under the other, with highlighted lines coloured.
export function TextBlock({ step }) {
  const highlighted = new Set(step.highlight);
  return (
    <ol aria-label="Working" className="space-y-1">
      {step.lines.map((line, i) => (
        <li key={i} aria-label={`${line}${highlighted.has(i) ? ', highlighted' : ''}`} className={`whitespace-pre-wrap rounded-md border px-2 py-1 font-mono text-sm transition-colors duration-300 ${highlighted.has(i) ? 'border-accent bg-accent/20' : 'border-transparent'}`}>
          {line}
        </li>
      ))}
    </ol>
  );
}

// Block "linked-list" (see src/blocks/linked-list.js for its step state).
// Nodes in a row, each with an arrow to the node it links to; pointer names sit under their node.
export function LinkedListBlock({ step }) {
  const highlighted = new Set(step.highlight);
  const valueOf = Object.fromEntries(step.nodes.map((node) => [node.id, node.value]));
  const names = (id) => Object.entries(step.pointers).filter(([, to]) => to === id).map(([name]) => name);
  return (
    <ol aria-label="Linked list" className="flex flex-wrap gap-1.5">
      {step.nodes.map(({ id, value }) => {
        const next = step.next[id] ? valueOf[step.next[id]] : 'null';
        return (
          <li key={id} aria-label={`Node ${value}, next ${next}${highlighted.has(id) ? ', highlighted' : ''}${names(id).length ? `, ${names(id).join(', ')}` : ''}`} className="flex flex-col items-start">
            <span className="flex items-center gap-1">
              <span className={`flex h-10 min-w-10 items-center justify-center rounded-md border px-2 font-mono text-sm transition-colors duration-300 ${highlighted.has(id) ? 'border-accent bg-accent/20' : 'border-line-strong bg-raised'}`}>
                {value}
              </span>
              <span aria-hidden className="font-mono text-xs text-fg-subtle">→ {next}</span>
            </span>
            <span className="mt-1 min-h-4 font-mono text-[11px] leading-tight text-accent">{names(id).join(' ')}</span>
          </li>
        );
      })}
    </ol>
  );
}

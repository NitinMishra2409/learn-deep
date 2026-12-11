// Block "stack" (see src/blocks/stack.js for its step state).
// Each lane is a column of scope boxes (stacks top first, queues front first); boxes in no lane are scopes kept alive.
export function StackBlock({ step }) {
  const highlighted = new Set(step.highlight);
  const placed = new Set(step.lanes.flatMap((lane) => lane.items));
  const kept = Object.keys(step.boxes).filter((id) => !placed.has(id));

  const box = (id) => {
    const { label, vars, parent } = step.boxes[id];
    const name = [label, highlighted.has(id) && 'highlighted', parent && `inside ${step.boxes[parent].label}`].filter(Boolean).join(', ');
    return (
      <li key={id} aria-label={name} className={`rounded-md border px-2 py-1.5 text-xs transition-colors duration-300 ${highlighted.has(id) ? 'border-accent bg-accent/20' : 'border-line-strong bg-raised'}`}>
        <div className="font-mono font-medium">{label}</div>
        {Object.entries(vars).map(([key, value]) => (
          <div key={key} className="font-mono text-fg-subtle">{key} = {String(value)}</div>
        ))}
        {parent && <div className="mt-0.5 text-[10px] text-accent">↑ {step.boxes[parent].label}</div>}
      </li>
    );
  };

  const column = (name, items) => (
    <div key={name} className="flex min-w-32 flex-col gap-1">
      <span className="text-[11px] text-fg-subtle">{name}</span>
      <ol aria-label={name} className="flex flex-col gap-1">{items.map(box)}</ol>
    </div>
  );

  return (
    <div className="flex flex-wrap gap-4">
      {step.lanes.map((lane) => column(`${lane.name} (${lane.kind})`, lane.kind === 'stack' ? [...lane.items].reverse() : lane.items))}
      {kept.length > 0 && column('Kept alive', kept)}
    </div>
  );
}

// Block "tree" (see src/blocks/tree.js for its step state).
// Nodes sit in in-order columns and depth rows, so a binary search tree reads left to right in sorted order.
const ROW = 56;

export function TreeBlock({ step }) {
  const { nodes, root } = step;
  const highlighted = new Set(step.highlight);
  const placed = [];
  const walk = (id, depth, parent, side) => {
    if (id == null) return;
    walk(nodes[id].left, depth + 1, id, 'left');
    placed.push({ id, depth, parent, side, column: placed.length });
    walk(nodes[id].right, depth + 1, id, 'right');
  };
  walk(root, 0, null, null);
  const at = Object.fromEntries(placed.map((p) => [p.id, p]));
  const x = (p) => ((p.column + 0.5) / placed.length) * 100;
  const y = (p) => p.depth * ROW + 20;
  const height = (Math.max(...placed.map((p) => p.depth)) + 1) * ROW;

  return (
    <div className="overflow-x-auto">
      <div className="relative" style={{ height, minWidth: placed.length * 44 }}>
        <svg aria-hidden className="absolute inset-0 h-full w-full overflow-visible">
          {placed.filter((p) => p.parent != null).map((p) => (
            <line key={p.id} x1={`${x(at[p.parent])}%`} y1={y(at[p.parent])} x2={`${x(p)}%`} y2={y(p)} className="stroke-line-strong" strokeWidth={1.5} />
          ))}
        </svg>
        <ul aria-label="Tree">
          {placed.map((p) => (
            <li
              key={p.id}
              aria-label={`${nodes[p.id].value}${highlighted.has(p.id) ? ', highlighted' : ''}${p.parent == null ? ', root' : `, ${p.side} child of ${nodes[p.parent].value}`}`}
              style={{ left: `${x(p)}%`, top: y(p) }}
              className={`absolute flex h-9 min-w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border px-1.5 font-mono text-xs transition-all duration-300 ${highlighted.has(p.id) ? 'border-accent bg-accent/20' : 'border-line-strong bg-raised'}`}
            >
              {nodes[p.id].value}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

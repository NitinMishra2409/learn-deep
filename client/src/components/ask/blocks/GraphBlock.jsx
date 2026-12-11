// Block "graph" (see src/blocks/graph.js for its step state).
// Nodes sit in columns by their distance from the first node (so a commit history reads left to right);
// pointer names sit under the node they point at.
const R = 18;
const COL = 84;
const ROW = 64;

// Breadth-first layers over the edges in both directions; nodes the first node can't reach start a new search.
function layout(nodes, edges) {
  const near = new Map(nodes.map((n) => [n, []]));
  for (const [a, b] of edges) { near.get(a).push(b); near.get(b).push(a); }
  const layer = new Map();
  let base = 0;
  for (const start of nodes) {
    if (layer.has(start)) continue;
    layer.set(start, base);
    const queue = [start];
    while (queue.length) {
      const n = queue.shift();
      for (const m of near.get(n)) if (!layer.has(m)) { layer.set(m, layer.get(n) + 1); queue.push(m); }
    }
    base = Math.max(...layer.values()) + 1;
  }
  const rows = new Map();
  const at = new Map();
  for (const n of nodes) {
    const col = layer.get(n);
    const row = rows.get(col) ?? 0;
    rows.set(col, row + 1);
    at.set(n, { x: R + 8 + col * COL, y: R + 8 + row * ROW });
  }
  return at;
}

export function GraphBlock({ step }) {
  const at = layout(step.nodes, step.edges);
  const highlighted = new Set(step.highlight);
  const names = (n) => Object.entries(step.pointers).filter(([, node]) => node === n).map(([name]) => name);
  const width = Math.max(...[...at.values()].map((p) => p.x)) + R + 8;
  const height = Math.max(...[...at.values()].map((p) => p.y)) + R + 24;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="max-w-full">
      <defs>
        <marker id="graph-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" className="fill-fg-subtle" />
        </marker>
      </defs>
      <g role="list" aria-label="Graph edges">
        {step.edges.map(([a, b], i) => {
          const p = at.get(a);
          const q = at.get(b);
          const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
          const [ux, uy] = [(q.x - p.x) / d, (q.y - p.y) / d];
          return (
            <line
              key={i}
              role="listitem"
              aria-label={`Edge ${a} to ${b}`}
              x1={p.x + ux * R} y1={p.y + uy * R} x2={q.x - ux * R} y2={q.y - uy * R}
              markerEnd={step.directed ? 'url(#graph-arrow)' : undefined}
              className="stroke-fg-subtle"
              strokeWidth="1.5"
            />
          );
        })}
      </g>
      <g role="list" aria-label="Graph nodes">
        {step.nodes.map((n) => {
          const { x, y } = at.get(n);
          const on = highlighted.has(n);
          return (
            <g key={n} role="listitem" aria-label={`Node ${n}${on ? ', highlighted' : ''}${names(n).length ? `, ${names(n).join(', ')}` : ''}`}>
              <circle cx={x} cy={y} r={R} className={`transition-colors duration-300 ${on ? 'fill-accent/20 stroke-accent' : 'fill-raised stroke-line-strong'}`} />
              <text x={x} y={y} textAnchor="middle" dominantBaseline="central" className="fill-fg font-mono text-xs">{n}</text>
              <text x={x} y={y + R + 12} textAnchor="middle" className="fill-accent font-mono text-[11px]">{names(n).join(' ')}</text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

// Block "graph": named nodes joined by edges (BFS, DFS, git commit histories).
// Step state: { directed: boolean (same in every step), nodes: string[] (unique ids; a step keeps every node
// of the step before and may add new ones), edges: [from, to][] (node ids), pointers: { name: node id },
// highlight: node id[] }.

export const name = 'graph';

export const prompt = `Block "graph": named nodes joined by edges, for BFS, DFS or git commit histories. Example:
{"title": "BFS from A", "block": "graph", "steps": [
  {"directed": false, "nodes": ["A", "B", "C", "D"], "edges": [["A", "B"], ["A", "C"], ["B", "D"]], "pointers": {"current": "A"}, "highlight": ["A"], "caption": "Start at A and mark it visited."},
  {"directed": false, "nodes": ["A", "B", "C", "D"], "edges": [["A", "B"], ["A", "C"], ["B", "D"]], "pointers": {"current": "B"}, "highlight": ["A", "B", "C"], "caption": "A's neighbours B and C join the queue; B is next."}
]}
- "nodes" lists 2 to 12 short unique names. A step keeps every node of the step before and may add new ones (like a new commit).
- "edges" lists [from, to] pairs of node names. For git, "directed" is true and each commit points to its parent.
- "directed" is the same in every step.
- "pointers" maps short names (like "current", "HEAD", "main") to node names.
- "highlight" lists node names to colour in this step (like visited nodes).`;

const isName = (value) => typeof value === 'string' && value.trim() !== '';

// Returns what is wrong, for the model to fix, or null.
export function check(steps) {
  if (typeof steps[0].directed !== 'boolean') return 'Each step needs "directed": true or false.';
  let before = [];
  for (const [i, step] of steps.entries()) {
    const at = `Step ${i + 1}`;
    if (step.directed !== steps[0].directed) return `${at}: "directed" must be the same in every step.`;
    const { nodes } = step;
    if (!Array.isArray(nodes) || nodes.length < 1 || nodes.length > 20 || !nodes.every(isName)) {
      return `${at}: "nodes" must list 1 to 20 names.`;
    }
    const known = new Set(nodes);
    if (known.size !== nodes.length) return `${at}: node names must be unique.`;
    const lost = before.find((node) => !known.has(node));
    if (lost !== undefined) return `${at}: node "${lost}" disappeared; keep every node of the step before.`;
    if (!Array.isArray(step.edges)) return `${at}: "edges" must be a list of [from, to] pairs.`;
    for (const edge of step.edges) {
      if (!Array.isArray(edge) || edge.length !== 2 || !edge.every((node) => known.has(node))) {
        return `${at}: each edge must be a [from, to] pair of node names in "nodes".`;
      }
    }
    if (!step.pointers || typeof step.pointers !== 'object' || Array.isArray(step.pointers)) return `${at}: "pointers" must be an object.`;
    for (const [pointer, node] of Object.entries(step.pointers)) {
      if (!known.has(node)) return `${at}: pointer "${pointer}" must name a node in "nodes".`;
    }
    if (!Array.isArray(step.highlight) || !step.highlight.every((node) => known.has(node))) {
      return `${at}: "highlight" must list node names in "nodes".`;
    }
    before = nodes;
  }
  return null;
}

// Only the fields the player draws reach the client.
export const clean = ({ directed, nodes, edges, pointers, highlight }) => ({ directed, nodes, edges, pointers, highlight });

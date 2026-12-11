// Block "tree": a binary tree whose nodes can change value, appear or disappear (BST insert, heapify, recursion trees).
// Step state: { root: id, nodes: { id: { value: number | short string, left?: id, right?: id } }, highlight: id[] }.
// Ids name nodes for the whole animation: a node that leaves the tree never comes back under the same id.

export const name = 'tree';

export const prompt = `Block "tree": a binary tree of nodes with ids. Example:
{"title": "Insert 6 into a BST", "block": "tree", "steps": [
  {"root": "a", "nodes": {"a": {"value": 8, "left": "b"}, "b": {"value": 3, "right": "c"}, "c": {"value": 5}}, "highlight": ["b"], "caption": "6 is greater than 3, so go right."},
  {"root": "a", "nodes": {"a": {"value": 8, "left": "b"}, "b": {"value": 3, "right": "c"}, "c": {"value": 5, "right": "d"}, "d": {"value": 6}}, "highlight": ["d"], "caption": "6 is greater than 5, so it becomes the right child of 5."}
]}
- "nodes" maps an id to {"value", "left", "right"}; "left" and "right" are optional ids of child nodes.
- "value" is a number or a short label like "fib(3)" (at most 12 characters).
- Every node hangs from "root" exactly once: no cycles, no shared children, no loose nodes. At most 31 nodes.
- A node keeps its id while it moves or changes value. Swap values to show heap swaps. A removed id is never reused.
- "highlight" lists node ids to colour in this step.`;

const isValue = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length >= 1 && v.length <= 12);

// Returns what is wrong, for the model to fix, or null.
export function check(steps) {
  const gone = new Set();
  let previous = new Set();
  for (const [i, step] of steps.entries()) {
    const at = `Step ${i + 1}`;
    const { nodes } = step;
    if (!nodes || typeof nodes !== 'object' || Array.isArray(nodes)) return `${at}: "nodes" must be an object of id to node.`;
    const ids = Object.keys(nodes);
    if (ids.length < 1 || ids.length > 31) return `${at}: give 1 to 31 nodes.`;
    for (const [id, node] of Object.entries(nodes)) {
      if (!node || typeof node !== 'object' || !isValue(node.value)) return `${at}: node "${id}" needs a "value" that is a number or a label of at most 12 characters.`;
      for (const side of ['left', 'right']) {
        if (node[side] != null && !Object.hasOwn(nodes, node[side])) return `${at}: node "${id}" has ${side} child "${node[side]}", which is not in "nodes".`;
      }
    }
    if (!Object.hasOwn(nodes, step.root)) return `${at}: "root" must be the id of a node.`;
    const seen = new Set();
    const stack = [step.root];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) return `${at}: node "${id}" is reached twice; the tree must have no cycles or shared children.`;
      seen.add(id);
      for (const child of [nodes[id].left, nodes[id].right]) if (child != null) stack.push(child);
    }
    if (seen.size !== ids.length) return `${at}: every node must hang from "root"; ${ids.filter((id) => !seen.has(id)).map((id) => `"${id}"`).join(', ')} do not.`;
    const back = ids.find((id) => gone.has(id));
    if (back) return `${at}: node "${back}" was removed earlier; give a new node a new id.`;
    for (const id of previous) if (!seen.has(id)) gone.add(id);
    previous = seen;
    if (!Array.isArray(step.highlight) || !step.highlight.every((id) => Object.hasOwn(nodes, id))) return `${at}: "highlight" must list ids of nodes in this step.`;
  }
  return null;
}

// Only the fields the player draws reach the client.
export const clean = ({ root, nodes, highlight }) => ({
  root,
  nodes: Object.fromEntries(Object.entries(nodes).map(([id, { value, left, right }]) => [id, { value, left: left ?? null, right: right ?? null }])),
  highlight,
});

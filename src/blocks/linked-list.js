// Block "linked-list": nodes joined by next links, with named pointers (reversal, insertion, cycle detection).
// Step state: { nodes: { id, value }[] (same in every step), next: { id: id | null }, pointers: { name: id | null }, highlight: id[] }.
// A node missing from "next" points to null.

export const name = 'linked-list';

export const prompt = `Block "linked-list": nodes joined by next links, with named pointers. Example:
{"title": "Reverse a linked list", "block": "linked-list", "steps": [
  {"nodes": [{"id": "a", "value": 1}, {"id": "b", "value": 2}], "next": {"a": "b", "b": null}, "pointers": {"head": "a", "prev": null, "curr": "a"}, "highlight": ["a"], "caption": "Start at the head with prev at null."},
  {"nodes": [{"id": "a", "value": 1}, {"id": "b", "value": 2}], "next": {"a": null, "b": "a"}, "pointers": {"head": "b", "prev": "b", "curr": null}, "highlight": ["b"], "caption": "Every link is flipped, so b is the new head."}
]}
- "nodes" holds 1 to 10 nodes with unique short "id"s and is the same in every step: change links, not nodes.
- "next" maps a node id to the id of the node it links to, or null.
- "pointers" maps short names (like "head", "prev", "curr", "slow", "fast") to a node id or null.
- "highlight" lists node ids to colour in this step.`;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// Returns what is wrong, for the model to fix, or null.
export function check(steps) {
  const first = steps[0].nodes;
  if (!Array.isArray(first) || first.length < 1 || first.length > 10 || !first.every((node) => isObject(node) && typeof node.id === 'string' && ['string', 'number'].includes(typeof node.value))) {
    return 'Each step needs "nodes": 1 to 10 objects with a string "id" and a "value".';
  }
  const ids = new Set(first.map((node) => node.id));
  if (ids.size !== first.length) return 'Node ids must be unique.';
  const known = (id) => id === null || ids.has(id);
  for (const [i, step] of steps.entries()) {
    const at = `Step ${i + 1}`;
    if (!Array.isArray(step.nodes) || step.nodes.length !== first.length || step.nodes.some((node, j) => node?.id !== first[j].id || node.value !== first[j].value)) return `${at}: "nodes" must be the same in every step.`;
    if (!isObject(step.next)) return `${at}: "next" must be an object.`;
    for (const [from, to] of Object.entries(step.next)) {
      if (!ids.has(from) || !known(to)) return `${at}: next of "${from}" must link a node id to a node id or null.`;
    }
    if (!isObject(step.pointers)) return `${at}: "pointers" must be an object.`;
    for (const [pointer, id] of Object.entries(step.pointers)) {
      if (!known(id)) return `${at}: pointer "${pointer}" must be a node id or null.`;
    }
    if (!Array.isArray(step.highlight) || !step.highlight.every((id) => ids.has(id))) return `${at}: "highlight" must list node ids.`;
  }
  return null;
}

// Only the fields the player draws reach the client.
export const clean = ({ nodes, next, pointers, highlight }) => ({ nodes: nodes.map(({ id, value }) => ({ id, value })), next, pointers, highlight });

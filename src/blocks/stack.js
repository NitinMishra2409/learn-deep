// Block "stack": stacks and queues of scope boxes (call stack, event loop, closures).
// Step state: {
//   lanes: [{ name, kind: 'stack' | 'queue', items: boxId[] }] (same names and kinds in every step),
//   boxes: { boxId: { label, vars: { name: value }, parent?: boxId } } (a box in no lane is a scope kept alive),
//   highlight: boxId[]
// }
// Between steps a stack pushes or pops one box at the top; a queue adds one at the back or takes one from the front.

export const name = 'stack';

export const prompt = `Block "stack": lanes (call stacks and queues) holding scope boxes with their variables. Use it for the call stack, recursion, closures and the event loop. Example:
{"title": "A closure keeps its scope alive", "block": "stack", "steps": [
  {"lanes": [{"name": "Call stack", "kind": "stack", "items": ["global", "make"]}], "boxes": {"global": {"label": "Global", "vars": {}}, "make": {"label": "makeCounter()", "vars": {"count": 0}, "parent": "global"}}, "highlight": ["make"], "caption": "makeCounter runs and creates count."},
  {"lanes": [{"name": "Call stack", "kind": "stack", "items": ["global"]}], "boxes": {"global": {"label": "Global", "vars": {"counter": "fn"}}, "make": {"label": "makeCounter()", "vars": {"count": 0}, "parent": "global"}}, "highlight": ["make"], "caption": "makeCounter returns, but counter still needs its scope, so it stays alive."}
]}
- "lanes" lists 1 to 3 lanes; each has a "name", a "kind" ("stack" or "queue") and "items": box ids, bottom or front first. Lane names and kinds are the same in every step.
- "boxes" maps short ids (at most 12 boxes) to {"label", "vars": {name: value}, "parent": id of the enclosing scope (optional)}. A box in no lane is a scope kept alive by a closure.
- Every id in "items", "parent" and "highlight" must be a key of "boxes"; a box sits in at most one lane once.
- From one step to the next, a stack pushes or pops at most one box at the top; a queue adds at most one box at the back or takes one from the front.`;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const same = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);

// Returns the reason a lane cannot go from `before` to `after` in one step, or null.
function move(kind, before, after) {
  if (same(before, after)) return null;
  if (after.length === before.length + 1 && same(before, after.slice(0, -1))) return null;
  if (kind === 'stack' && after.length === before.length - 1 && same(after, before.slice(0, -1))) return null;
  if (kind === 'queue' && after.length === before.length - 1 && same(after, before.slice(1))) return null;
  return kind === 'stack' ? 'may only push or pop one box at the top' : 'may only add one box at the back or take one from the front';
}

// Returns what is wrong, for the model to fix, or null.
export function check(steps) {
  for (const [i, step] of steps.entries()) {
    const at = `Step ${i + 1}`;
    if (!isObject(step.boxes) || Object.keys(step.boxes).length > 12) return `${at}: "boxes" must be an object of at most 12 boxes.`;
    const known = (id) => Object.hasOwn(step.boxes, id);
    for (const [id, box] of Object.entries(step.boxes)) {
      if (!isObject(box) || !isText(box.label)) return `${at}: box "${id}" needs a "label".`;
      if (!isObject(box.vars) || !Object.values(box.vars).every((v) => typeof v === 'string' || Number.isFinite(v))) {
        return `${at}: box "${id}" needs "vars" mapping names to strings or numbers.`;
      }
      if (box.parent !== undefined && !known(box.parent)) return `${at}: box "${id}" has a "parent" that is not another box.`;
    }
    for (const id of Object.keys(step.boxes)) {
      const chain = new Set();
      for (let box = id; box !== undefined; box = step.boxes[box].parent) {
        if (chain.has(box)) return `${at}: box "${id}" has a "parent" chain that loops back on itself.`;
        chain.add(box);
      }
    }
    if (!Array.isArray(step.lanes) || step.lanes.length < 1 || step.lanes.length > 3) return `${at}: give 1 to 3 "lanes".`;
    const placed = new Set();
    for (const lane of step.lanes) {
      if (!isObject(lane) || !isText(lane.name) || !['stack', 'queue'].includes(lane.kind) || !Array.isArray(lane.items)) {
        return `${at}: each lane needs a "name", a "kind" of "stack" or "queue", and "items".`;
      }
      for (const id of lane.items) {
        if (!known(id)) return `${at}: lane "${lane.name}" holds "${id}", which is not in "boxes".`;
        if (placed.has(id)) return `${at}: box "${id}" sits in a lane more than once.`;
        placed.add(id);
      }
    }
    if (!Array.isArray(step.highlight) || !step.highlight.every(known)) return `${at}: "highlight" must list ids from "boxes".`;
    if (i === 0) continue;
    const before = steps[i - 1].lanes;
    if (before.length !== step.lanes.length) return `${at}: the lanes must be the same in every step.`;
    for (const [j, lane] of step.lanes.entries()) {
      if (lane.name !== before[j].name || lane.kind !== before[j].kind) return `${at}: the lanes must keep the same names and kinds in every step.`;
      const wrong = move(lane.kind, before[j].items, lane.items);
      if (wrong) return `${at}: lane "${lane.name}" ${wrong}.`;
    }
  }
  return null;
}

// Only the fields the player draws reach the client.
export const clean = ({ lanes, boxes, highlight }) => ({
  lanes: lanes.map(({ name: laneName, kind, items }) => ({ name: laneName, kind, items })),
  boxes: Object.fromEntries(Object.entries(boxes).map(([id, { label, vars, parent }]) => [id, parent === undefined ? { label, vars } : { label, vars, parent }])),
  highlight,
});

// Animations (ADR 0003): the model writes a JSON step script for one fixed building block;
// the server checks it against that block's rules before the client draws it.
// Each block lives in src/blocks/<name>.js and exports { name, prompt, check(steps), clean(step) }.
import * as array from './blocks/array.js';
import * as graph from './blocks/graph.js';
import * as grid from './blocks/grid.js';
import * as stack from './blocks/stack.js';
import * as tree from './blocks/tree.js';
import * as linkedList from './blocks/linked-list.js';
import * as hashMap from './blocks/hash-map.js';
import * as text from './blocks/text.js';

const BLOCKS = new Map([array, graph, grid, stack, tree, linkedList, hashMap, text].map((block) => [block.name, block]));

export const ANIMATION_MODEL = 'poolside/laguna-xs-2.1';

export const ANIMATION_PROMPT = `You make step-by-step animations of programming and maths concepts on a small example.
Reply with one JSON object and nothing else:
{"title": string, "block": the name of one building block below, "steps": [each step is that block's state plus "caption"]}
Every step has a "caption": one sentence saying what happens in this step and why. Use 3 to 15 steps.

Building blocks:

${[...BLOCKS.values()].map((block) => block.prompt).join('\n\n')}

If no building block fits the concept, reply {"block": "none"}.`;

export const knownBlock = (name) => BLOCKS.has(name);

// Models wrap JSON in fences or prose: take the outermost {...}.
export function parseStepScript(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

// Returns a problem description for the model to fix, or null when the script is drawable.
export function checkStepScript(script) {
  if (!script || typeof script !== 'object') return 'That was not valid JSON. Reply with one JSON object only: double-quoted keys and strings, null instead of undefined, no comments, every bracket closed.';
  if (typeof script.block !== 'string') return 'Set "block" to the name of one building block.';
  if (typeof script.title !== 'string' || !script.title.trim()) return 'Give a non-empty "title".';
  if (!Array.isArray(script.steps) || script.steps.length < 1 || script.steps.length > 30) return 'Give 1 to 30 "steps".';
  for (const [i, step] of script.steps.entries()) {
    if (!step || typeof step !== 'object' || Array.isArray(step)) return `Step ${i + 1} must be an object.`;
    if (typeof step.caption !== 'string' || !step.caption.trim()) return `Step ${i + 1}: give a non-empty "caption".`;
  }
  return BLOCKS.get(script.block).check(script.steps);
}

export function cleanStepScript({ title, block, steps }) {
  const { clean } = BLOCKS.get(block);
  return { title, block, steps: steps.map((step) => ({ ...clean(step), caption: step.caption })) };
}

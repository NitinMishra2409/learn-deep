// Animations (ADR 0003): the model writes a JSON step script for one fixed building block;
// the server checks it against that block's rules before the client draws it.

export const ANIMATION_MODEL = 'poolside/laguna-xs-2.1';

export const ANIMATION_PROMPT = `You make step-by-step animations of programming and maths concepts on a small example.
Reply with one JSON object and nothing else. The "block" field is always the word "array". Example:
{"title": "Binary search for 7", "block": "array", "steps": [
  {"array": [1, 3, 5, 7, 9], "pointers": {"lo": 0, "hi": 4, "mid": 2}, "highlight": [2], "caption": "5 is less than 7, so the target must be to the right."},
  {"array": [1, 3, 5, 7, 9], "pointers": {"lo": 3, "hi": 4, "mid": 3}, "highlight": [3], "caption": "7 equals the target: found at index 3."}
]}
Rules:
- "array" holds 3 to 12 numbers and is the same in every step.
- "pointers" maps short names (like "lo", "hi", "mid", "left", "right", "i") to indexes inside the array.
- "highlight" lists indexes to colour in this step.
- "caption" says in one sentence what happens in this step and why.
- If pointers lo, hi and mid all exist, mid must equal floor((lo + hi) / 2).
- Use 3 to 15 steps.
If the concept cannot be shown as numbers in an array with pointers, reply {"block": "none"}.`;

export const BLOCKS = new Set(['array']);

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

const isIndex = (value, length) => Number.isInteger(value) && value >= 0 && value < length;

// Returns a problem description for the model to fix, or null when the script is drawable.
export function checkStepScript(script) {
  if (!script || typeof script !== 'object') return 'Reply with one JSON object.';
  if (typeof script.block !== 'string') return 'Set "block" to the word "array".';
  if (typeof script.title !== 'string' || !script.title.trim()) return 'Give a non-empty "title".';
  if (!Array.isArray(script.steps) || script.steps.length < 1 || script.steps.length > 30) return 'Give 1 to 30 "steps".';
  const first = script.steps[0]?.array;
  if (!Array.isArray(first) || first.length < 1 || first.length > 20 || !first.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return 'Each step needs an "array" of 1 to 20 numbers.';
  }
  for (const [i, step] of script.steps.entries()) {
    const at = `Step ${i + 1}`;
    if (!step || typeof step !== 'object') return `${at} must be an object.`;
    if (!Array.isArray(step.array) || step.array.length !== first.length || step.array.some((n, j) => n !== first[j])) {
      return `${at}: "array" must be the same in every step.`;
    }
    if (!step.pointers || typeof step.pointers !== 'object' || Array.isArray(step.pointers)) return `${at}: "pointers" must be an object.`;
    for (const [name, index] of Object.entries(step.pointers)) {
      if (!isIndex(index, first.length)) return `${at}: pointer "${name}" must be an index inside the array.`;
    }
    if (!Array.isArray(step.highlight) || !step.highlight.every((index) => isIndex(index, first.length))) {
      return `${at}: "highlight" must list indexes inside the array.`;
    }
    if (typeof step.caption !== 'string' || !step.caption.trim()) return `${at}: give a non-empty "caption".`;
    const { lo, hi, mid } = step.pointers;
    if ([lo, hi, mid].every((p) => p !== undefined) && mid !== Math.floor((lo + hi) / 2)) {
      return `${at}: mid must equal floor((lo + hi) / 2).`;
    }
  }
  return null;
}

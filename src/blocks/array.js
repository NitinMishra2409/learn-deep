// Block "array": cells with named pointers and highlights (binary search, two pointers, sliding window).
// Step state: { array: number[] (same in every step), pointers: { name: index }, highlight: index[] }.

export const name = 'array';

export const prompt = `Block "array": numbers in a row with named pointers. Example:
{"title": "Binary search for 7", "block": "array", "steps": [
  {"array": [1, 3, 5, 7, 9], "pointers": {"lo": 0, "hi": 4, "mid": 2}, "highlight": [2], "caption": "5 is less than 7, so the target must be to the right."},
  {"array": [1, 3, 5, 7, 9], "pointers": {"lo": 3, "hi": 4, "mid": 3}, "highlight": [3], "caption": "7 equals the target: found at index 3."}
]}
- "array" holds 3 to 12 numbers and is the same in every step.
- "pointers" maps short names (like "lo", "hi", "mid", "left", "right", "i") to indexes inside the array.
- "highlight" lists indexes to colour in this step.
- If pointers lo, hi and mid all exist, mid must equal floor((lo + hi) / 2).`;

const isIndex = (value, length) => Number.isInteger(value) && value >= 0 && value < length;

// Returns what is wrong, for the model to fix, or null.
export function check(steps) {
  const first = steps[0].array;
  if (!Array.isArray(first) || first.length < 1 || first.length > 20 || !first.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return 'Each step needs an "array" of 1 to 20 numbers.';
  }
  for (const [i, step] of steps.entries()) {
    const at = `Step ${i + 1}`;
    if (!Array.isArray(step.array) || step.array.length !== first.length || step.array.some((n, j) => n !== first[j])) {
      return `${at}: "array" must be the same in every step.`;
    }
    if (!step.pointers || typeof step.pointers !== 'object' || Array.isArray(step.pointers)) return `${at}: "pointers" must be an object.`;
    for (const [pointer, index] of Object.entries(step.pointers)) {
      if (!isIndex(index, first.length)) return `${at}: pointer "${pointer}" must be an index inside the array.`;
    }
    if (!Array.isArray(step.highlight) || !step.highlight.every((index) => isIndex(index, first.length))) {
      return `${at}: "highlight" must list indexes inside the array.`;
    }
    const { lo, hi, mid } = step.pointers;
    if ([lo, hi, mid].every((p) => p !== undefined) && mid !== Math.floor((lo + hi) / 2)) {
      return `${at}: mid must equal floor((lo + hi) / 2).`;
    }
  }
  return null;
}

// Only the fields the player draws reach the client.
export const clean = ({ array, pointers, highlight }) => ({ array, pointers, highlight });

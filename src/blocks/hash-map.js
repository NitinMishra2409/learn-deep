// Block "hash-map": a row of buckets, each a chain of entries (hashing, collisions, chaining, lookups).
// Step state: { buckets: (string | number)[][] (same number of buckets in every step), highlight: bucket index[] }.

export const name = 'hash-map';

export const prompt = `Block "hash-map": buckets of a hash table, each holding a chain of entries. Example:
{"title": "A hash map collision", "block": "hash-map", "steps": [
  {"buckets": [["apple: 3"], [], ["kiwi: 5"]], "highlight": [], "caption": "Three buckets hold two keys."},
  {"buckets": [["apple: 3", "plum: 1"], [], ["kiwi: 5"]], "highlight": [0], "caption": "plum also hashes to bucket 0, so it joins that chain."}
]}
- "buckets" holds 2 to 12 buckets, the same number in every step; entries in a bucket can be added or removed.
- Each bucket is a list of 0 to 8 entries; an entry is a short string (like "key: value") or a number.
- "highlight" lists bucket indexes to colour in this step.`;

const isEntry = (entry) => typeof entry === 'string' || (typeof entry === 'number' && Number.isFinite(entry));

// Returns what is wrong, for the model to fix, or null.
export function check(steps) {
  const count = steps[0].buckets?.length;
  if (!Number.isInteger(count) || count < 2 || count > 12) return 'Each step needs "buckets": a list of 2 to 12 buckets.';
  for (const [i, step] of steps.entries()) {
    const at = `Step ${i + 1}`;
    if (!Array.isArray(step.buckets) || step.buckets.length !== count) return `${at}: keep the same number of "buckets" in every step.`;
    if (!step.buckets.every((bucket) => Array.isArray(bucket) && bucket.length <= 8 && bucket.every(isEntry))) {
      return `${at}: each bucket must be a list of up to 8 strings or numbers.`;
    }
    if (!Array.isArray(step.highlight) || !step.highlight.every((index) => Number.isInteger(index) && index >= 0 && index < count)) {
      return `${at}: "highlight" must list bucket indexes.`;
    }
  }
  return null;
}

// Only the fields the player draws reach the client.
export const clean = ({ buckets, highlight }) => ({ buckets, highlight });

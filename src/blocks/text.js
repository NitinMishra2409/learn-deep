// Block "text": free text or equations worked line by line (algebra, modular arithmetic, proofs).
// Step state: { lines: string[] (1 to 8 lines of up to 120 characters; may change every step), highlight: line index[] }.

export const name = 'text';

export const prompt = `Block "text": free text or equations worked line by line, for maths that is not a data structure. Example:
{"title": "Solve 3x ≡ 4 (mod 7)", "block": "text", "steps": [
  {"lines": ["3x ≡ 4 (mod 7)"], "highlight": [0], "caption": "To isolate x we need the inverse of 3 mod 7."},
  {"lines": ["3x ≡ 4 (mod 7)", "3 · 5 = 15 ≡ 1 (mod 7)"], "highlight": [1], "caption": "5 is the inverse of 3, since 15 leaves 1."},
  {"lines": ["3x ≡ 4 (mod 7)", "x ≡ 4 · 5 = 20 ≡ 6 (mod 7)"], "highlight": [1], "caption": "Multiply both sides by 5: x is 6."}
]}
- "lines" holds 1 to 8 plain-text lines of up to 120 characters; write maths with Unicode symbols (≡ · ² √ ≤), not LaTeX.
- Lines can change from step to step.
- "highlight" lists line indexes to colour in this step.`;

// Returns what is wrong, for the model to fix, or null.
export function check(steps) {
  for (const [i, step] of steps.entries()) {
    const at = `Step ${i + 1}`;
    if (!Array.isArray(step.lines) || step.lines.length < 1 || step.lines.length > 8 || !step.lines.every((line) => typeof line === 'string' && line.length <= 120)) {
      return `${at}: "lines" must hold 1 to 8 strings of up to 120 characters.`;
    }
    if (!Array.isArray(step.highlight) || !step.highlight.every((index) => Number.isInteger(index) && index >= 0 && index < step.lines.length)) {
      return `${at}: "highlight" must list line indexes.`;
    }
  }
  return null;
}

// Only the fields the player draws reach the client.
export const clean = ({ lines, highlight }) => ({ lines, highlight });

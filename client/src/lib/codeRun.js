// Pure helpers for presenting a runner response (POST /api/problems/:id/run).
// Hidden cases arrive as { verdict, hidden: true } only; nothing here ever invents their input or
// expected output, and the capture evidence for them stays { verdict, hidden: true }.

export const VERDICTS = {
  pass: 'Pass',
  wrong: 'Wrong answer',
  'compile-error': 'Compile error',
  'runtime-error': 'Runtime error',
  timeout: 'Too slow (timeout)',
  ran: 'Ran',
};
export const GOOD = ['pass', 'ran'];
export const verdictLabel = (verdict) => VERDICTS[verdict] ?? verdict;
export const isGood = (verdict) => GOOD.includes(verdict);

// A failing case the learner can capture as a Wrong Path.
export const capturable = (c) => ['wrong', 'runtime-error', 'timeout'].includes(c.verdict);

// One-line verdict summary under the heading.
export function summarize(result, { custom = false } = {}) {
  if (result.verdict === 'compile-error') return 'The code did not compile. Read the compiler output below.';
  const cases = result.cases ?? [];
  if (custom) return result.verdict === 'ran' ? 'Ran on your custom input.' : `${verdictLabel(result.verdict)} on your custom input.`;
  if (!cases.length) return 'This Problem has no authored test cases yet. Try the custom input.';
  const passed = cases.filter((c) => c.verdict === 'pass').length;
  const hidden = cases.filter((c) => c.hidden).length;
  const base = `${passed} of ${cases.length} case${cases.length === 1 ? '' : 's'} passed`;
  return hidden ? `${base} (${hidden} hidden)` : base;
}

// What gets stored on a Wrong Path as `failingCase`. A snapshot copy, never a live reference.
export function failingEvidence(failing) {
  if (failing.hidden) return { verdict: failing.verdict, hidden: true };
  return { ...failing };
}

const trimEnd = (line) => line.replace(/[ \t\r]+$/, '');
const linesOf = (text) => String(text ?? '').replace(/\n+$/, '').split('\n').map(trimEnd);

// Line-by-line comparison of expected and actual output (the runner ignores trailing spaces and
// trailing blank lines, so the diff does too). Returns rows of { expected, actual, same }, where a
// missing line is `null`.
export function diffLines(expected, actual) {
  const e = String(expected ?? '') === '' ? [] : linesOf(expected);
  const a = String(actual ?? '') === '' ? [] : linesOf(actual);
  const rows = [];
  for (let i = 0; i < Math.max(e.length, a.length); i++) {
    const left = i < e.length ? e[i] : null;
    const right = i < a.length ? a[i] : null;
    rows.push({ expected: left, actual: right, same: left === right });
  }
  return rows;
}

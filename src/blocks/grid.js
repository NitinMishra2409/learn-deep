// Block "grid": a table of cells with named pointers and highlights (DP tables, matrix traversals).
// Step state: { grid: (number | string | null)[][] (same rows and columns in every step; values may change),
//   pointers: { name: [row, col] }, highlight: [row, col][] }. null is an empty cell.

export const name = 'grid';

export const prompt = `Block "grid": a table of cells with named pointers, for DP tables and matrix walks. Example:
{"title": "LCS of \\"AB\\" and \\"B\\"", "block": "grid", "steps": [
  {"grid": [[0, 0], [0, null], [0, null]], "pointers": {"cell": [1, 1]}, "highlight": [[0, 0]], "caption": "A is not B, so take the best neighbour: 0."},
  {"grid": [[0, 0], [0, 0], [0, 1]], "pointers": {"cell": [2, 1]}, "highlight": [[1, 0], [2, 1]], "caption": "B equals B, so take the diagonal plus one: 1."}
]}
- "grid" is a list of rows, 1 to 8 rows of 1 to 8 cells, every row the same length. Keep the same number of rows and columns in every step; cell values may change (a DP table fills in).
- A cell is a number, a short text (up to 3 characters) or null for an empty cell.
- "pointers" maps short names (like "i", "cell", "pos") to [row, col] inside the grid.
- "highlight" lists [row, col] cells to colour in this step.`;

const isCell = (value) => value === null || (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= 3);
const isPosition = (value, rows, cols) => Array.isArray(value) && value.length === 2
  && Number.isInteger(value[0]) && value[0] >= 0 && value[0] < rows
  && Number.isInteger(value[1]) && value[1] >= 0 && value[1] < cols;

// Returns what is wrong, for the model to fix, or null.
export function check(steps) {
  const first = steps[0].grid;
  if (!Array.isArray(first) || first.length < 1 || first.length > 8 || !Array.isArray(first[0]) || first[0].length < 1 || first[0].length > 8) {
    return 'Each step needs a "grid" of 1 to 8 rows of 1 to 8 cells.';
  }
  const rows = first.length;
  const cols = first[0].length;
  for (const [i, step] of steps.entries()) {
    const at = `Step ${i + 1}`;
    if (!Array.isArray(step.grid) || step.grid.length !== rows || step.grid.some((row) => !Array.isArray(row) || row.length !== cols)) {
      return `${at}: "grid" must have ${rows} rows of ${cols} cells, like step 1.`;
    }
    if (!step.grid.every((row) => row.every(isCell))) return `${at}: each cell must be a number, a short text or null.`;
    if (!step.pointers || typeof step.pointers !== 'object' || Array.isArray(step.pointers)) return `${at}: "pointers" must be an object.`;
    for (const [pointer, position] of Object.entries(step.pointers)) {
      if (!isPosition(position, rows, cols)) return `${at}: pointer "${pointer}" must be a [row, col] inside the grid.`;
    }
    if (!Array.isArray(step.highlight) || !step.highlight.every((position) => isPosition(position, rows, cols))) {
      return `${at}: "highlight" must list [row, col] cells inside the grid.`;
    }
  }
  return null;
}

// Only the fields the player draws reach the client.
export const clean = ({ grid, pointers, highlight }) => ({ grid, pointers, highlight });

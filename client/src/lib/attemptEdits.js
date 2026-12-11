// Pure edits of an Attempt's Wrong Path and Alternative Solution lists. The server stores each
// list as one array, so every edit builds the whole new array. Wrong Paths may carry runner
// evidence (`code`, `failingCase`): editing never touches it, whatever is passed in `changes`.

const TEXT_FIELDS = ['description', 'whyItFails'];

export function editWrongPath(list, index, changes) {
  return list.map((w, i) => {
    if (i !== index) return w;
    const next = { ...w };
    for (const key of TEXT_FIELDS) if (typeof changes[key] === 'string') next[key] = changes[key];
    return next;
  });
}

// Follow-up edit on a closed Attempt: only `whyItFails` may change.
export function expandWhy(list, index, whyItFails) {
  return editWrongPath(list, index, { whyItFails });
}

export const removeAt = (list, index) => list.filter((_, i) => i !== index);

// A new Wrong Path; `evidence` is { code?, failingCase? } copied from a runner failure.
export function newWrongPath({ description = '', whyItFails, code, failingCase }) {
  return {
    description,
    whyItFails,
    ...(code !== undefined && { code }),
    ...(failingCase !== undefined && { failingCase }),
  };
}

export const editAlternative = (list, index, description) => list.map((s, i) => (i === index ? { ...s, description } : s));

export const hasEvidence = (w) => w?.code !== undefined || w?.failingCase !== undefined;

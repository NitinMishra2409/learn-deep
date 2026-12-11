// Kind-specific wording for Wrong Paths: the ONE place to change it (ticket #40 refines the
// project/drill/math entries). A Wrong Path is always { description, whyItFails } on the server;
// only the labels change per Problem kind.
//   description / why   field labels (also the accessible names of the inputs)
//   whyPlaceholder      hint inside the required "why" field
//   noun                what one entry is called in buttons, e.g. "Add Wrong Path"
export const WRONG_PATH_LABELS = {
  code: {
    description: 'The approach that fails',
    why: 'Why it fails',
    whyPlaceholder: 'Counter-example, wrong output, too slow. Required.',
  },
  project: {
    description: 'What I assumed',
    why: 'Why it broke',
    whyPlaceholder: 'What you saw and why the assumption was wrong. Required.',
  },
  drill: {
    description: 'Command I ran',
    why: 'Why it was wrong',
    whyPlaceholder: 'What the command did instead of what you wanted. Required.',
  },
  math: {
    description: 'The wrong step',
    why: 'Why it fails',
    whyPlaceholder: 'Why the step is wrong (try a value such as x = 1). Required.',
  },
};

export function wrongPathLabels(kind) {
  return WRONG_PATH_LABELS[kind] ?? WRONG_PATH_LABELS.code;
}

// Kind-specific wording for the other Attempt fields.
export const FIELD_LABELS = {
  math: { firstIdea: 'First Idea', firstIdeaHint: 'Write your first steps in plain text before any hint.', workingApproach: 'Working steps' },
  default: { firstIdea: 'First Idea', firstIdeaHint: 'Before any hint: what would you try first, and why?', workingApproach: 'Working approach' },
};
export const fieldLabels = (kind) => FIELD_LABELS[kind] ?? FIELD_LABELS.default;

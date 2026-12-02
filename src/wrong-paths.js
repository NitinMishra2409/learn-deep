const text = (value) => typeof value === 'string';
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const failures = ['wrong', 'runtime-error', 'timeout', 'compile-error'];

// Hidden cases may carry only their verdict and the hidden marker.
function validFailingCase(value) {
  if (!object(value) || !failures.includes(value.verdict)) return false;
  if (value.hidden === true) return Object.keys(value).every((key) => ['verdict', 'hidden'].includes(key));
  if (value.verdict === 'compile-error') {
    return text(value.compileOutput) && Object.keys(value).every((key) => ['verdict', 'compileOutput'].includes(key));
  }
  const rules = { verdict: text, input: text, expected: (v) => v === null || text(v), actual: text, error: text };
  return Object.entries(value).every(([key, field]) => Object.hasOwn(rules, key) && rules[key](field));
}

export function validWrongPath(value) {
  return object(value) && text(value.description) && text(value.whyItFails) && value.whyItFails.trim() !== ''
    && Object.keys(value).every((key) => ['description', 'whyItFails', 'code', 'failingCase'].includes(key))
    && (!Object.hasOwn(value, 'code') || text(value.code))
    && (!Object.hasOwn(value, 'failingCase') || validFailingCase(value.failingCase));
}

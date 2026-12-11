// Smart Editorial parser: turns the plain-text `statement` / `solution` strings of a Problem
// into typed blocks. It only ever produces TEXT (never markup), and the renderer only ever
// puts that text into React text nodes, so literal HTML in content (Web Dev Problems) is shown,
// never executed.
//
// Block types:
//   { type: 'heading',  text }
//   { type: 'paragraph', text }                        lines kept (render with pre-line)
//   { type: 'steps',    start, items: [text] }         "1. ..." lists
//   { type: 'list',     items: [text] }                "- ..." lists
//   { type: 'example',  input, output }                bare "Input:" ... "Output:" ... pair
//   { type: 'callout',  tone, label, text }            tone: checkpoint | wrong-path | alternative
//   { type: 'code',     text, language, filename? }    language: cpp | sh | text
//
// Inline: parseInline(text) -> [{ type: 'text' | 'code', text }] (backtick spans and HTML tags).

const COMMANDS = 'git|docker|docker-compose|cd|ls|mkdir|touch|rm|cp|mv|echo|printf|npm|npx|node|curl|chmod|pwd|gh|ssh|sudo';
const COMMAND = new RegExp(`^(\\$\\s+)?(${COMMANDS})(\\s|$)`);
const FILE_LABEL = /^[\w.-]+\.(html|css|js|jsx|json|cpp|txt|md|sh|py)$/;
const EXAMPLE_IN = /^(sample\s+)?input(\s+\d+)?:$/i;
const EXAMPLE_OUT = /^(sample\s+)?output(\s+\d+)?:$/i;
const CALLOUTS = [
  [/^checkpoint\s*:\s*/i, 'checkpoint', 'Checkpoint'],
  [/^wrong path\s*:\s*/i, 'wrong-path', 'Wrong Path'],
  [/^alternative solution\s*:\s*/i, 'alternative', 'Alternative Solution'],
];
const STEP = /^(\d+)[.)]\s+(.*)$/;
const BULLET = /^[-•]\s+(.*)$/;

const isBlank = (line) => line.trim() === '';
const isIndentedCode = (line) => /^( {4}|\t)\S/.test(line);

function isCommand(line) {
  const t = line.trim();
  if (!COMMAND.test(t)) return false;
  // "git status --short should be empty." is prose; "git add ." is a command.
  if (/\.$/.test(t) && !/(\s|\/)\.$/.test(t)) return false;
  return !/\b(must|should|will|means)\b/.test(t);
}

function isHeading(line, next) {
  const t = line.trim();
  if (!t || next === undefined || t.length > 80) return false;
  if (!/^[A-Z]/.test(t) || !/[A-Za-z]/.test(t)) return false;
  if (/[.,;:?!]$/.test(t) || /:\s/.test(t) || /[={}<>]/.test(t)) return false;
  if (t.split(/\s+/).length > 12) return false;
  if (isCommand(t) || FILE_LABEL.test(t) || STEP.test(t) || BULLET.test(t)) return false;
  return true;
}

export function looksLikeCode(text) {
  return /^\s*#include\s*[<"]/m.test(text) || /^\s*int\s+main\s*\(/m.test(text) || /^\s*using\s+namespace\s+std\s*;/m.test(text);
}

export function parseEditorial(text) {
  const source = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
  if (!source.trim()) return [];
  if (looksLikeCode(source)) return [{ type: 'code', text: source, language: 'cpp' }];

  const lines = source.split('\n');
  const blocks = [];
  let para = [];
  const flushPara = () => {
    if (para.length) blocks.push({ type: 'paragraph', text: para.join('\n') });
    para = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    const prevBlank = i === 0 || isBlank(lines[i - 1]);

    if (isBlank(line)) { flushPara(); i++; continue; }

    // ``` fenced block
    if (trimmed.startsWith('```')) {
      flushPara();
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) body.push(lines[i++]);
      i++;
      blocks.push({ type: 'code', text: body.join('\n'), language: 'text' });
      continue;
    }

    // Input: ... Output: ... example pair (bare labels only; "Input: one integer n" stays prose)
    if (EXAMPLE_IN.test(trimmed)) {
      let j = i + 1;
      while (j < lines.length && !EXAMPLE_OUT.test(lines[j].trim()) && !isBlank(lines[j])) j++;
      if (j < lines.length && EXAMPLE_OUT.test(lines[j].trim())) {
        const input = lines.slice(i + 1, j);
        let k = j + 1;
        while (k < lines.length && !isBlank(lines[k])) k++;
        flushPara();
        blocks.push({ type: 'example', input: input.join('\n'), output: lines.slice(j + 1, k).join('\n') });
        i = k;
        continue;
      }
    }

    // Checkpoint: / Wrong Path: / Alternative Solution: callouts run to the next blank line
    const callout = CALLOUTS.find(([re]) => re.test(trimmed));
    if (callout) {
      flushPara();
      const body = [trimmed.replace(callout[0], '')];
      i++;
      while (i < lines.length && !isBlank(lines[i])) body.push(lines[i++].trim());
      blocks.push({ type: 'callout', tone: callout[1], label: callout[2], text: body.join('\n').trim() });
      continue;
    }

    // file label followed by its contents (index.html / styles.css listings)
    if (prevBlank && FILE_LABEL.test(trimmed) && i + 1 < lines.length && !isBlank(lines[i + 1])) {
      flushPara();
      const body = [];
      i++;
      while (i < lines.length && !isBlank(lines[i])) body.push(lines[i++]);
      blocks.push({ type: 'code', text: body.join('\n'), language: 'text', filename: trimmed });
      continue;
    }

    // consecutive shell commands / indented code
    if (isCommand(line) || isIndentedCode(line)) {
      flushPara();
      const test = isCommand(line) ? isCommand : isIndentedCode;
      const body = [];
      while (i < lines.length && test(lines[i])) body.push(lines[i++].replace(/^( {4}|\t)/, '').replace(/^\$\s+/, ''));
      blocks.push({ type: 'code', text: body.join('\n'), language: test === isCommand ? 'sh' : 'text' });
      continue;
    }

    // numbered steps
    if (STEP.test(trimmed)) {
      flushPara();
      const items = [];
      const start = Number(trimmed.match(STEP)[1]);
      while (i < lines.length && STEP.test(lines[i].trim())) {
        const item = [lines[i].trim().match(STEP)[2]];
        i++;
        while (i < lines.length && !isBlank(lines[i]) && /^\s/.test(lines[i]) && !STEP.test(lines[i].trim())) item.push(lines[i++].trim());
        items.push(item.join(' '));
      }
      blocks.push({ type: 'steps', start, items });
      continue;
    }

    if (BULLET.test(trimmed)) {
      flushPara();
      const items = [];
      while (i < lines.length && BULLET.test(lines[i].trim())) items.push(lines[i++].trim().match(BULLET)[1]);
      blocks.push({ type: 'list', items });
      continue;
    }

    if (prevBlank && para.length === 0 && isHeading(line, lines[i + 1])) {
      blocks.push({ type: 'heading', text: trimmed });
      i++;
      continue;
    }

    para.push(trimmed);
    i++;
  }
  flushPara();
  return blocks;
}

// `code` spans: backticks and HTML-looking tags such as <p> or </main>. Always plain text.
const INLINE = /`([^`\n]+)`|(<\/?[A-Za-z!][^<>\n]*>)/g;
export function parseInline(text) {
  const out = [];
  let last = 0;
  for (const m of String(text).matchAll(INLINE)) {
    if (m.index > last) out.push({ type: 'text', text: text.slice(last, m.index) });
    out.push({ type: 'code', text: m[1] ?? m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

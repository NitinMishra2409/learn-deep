// Tiny syntax colouring for editorial code blocks. Returns [{ text, kind }]; kind is
// 'keyword' | 'string' | 'comment' | 'number' | 'preproc' | 'command' | 'flag' | undefined.
// Output is data only, rendered as React text nodes (never markup).
const CPP_KEYWORDS = 'int|long|short|char|bool|void|double|float|auto|const|static|struct|class|return|if|else|for|while|do|break|continue|switch|case|default|using|namespace|std|true|false|unsigned|signed|new|delete|template|typename|vector|string|cin|cout|endl';
const CPP = new RegExp(`(\\/\\/.*$)|("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*')|(#\\s*\\w+)|\\b(${CPP_KEYWORDS})\\b|\\b(\\d+(?:\\.\\d+)?)\\b`, 'gm');
const KINDS = ['comment', 'string', 'preproc', 'keyword', 'number'];

function tokenizeCpp(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(CPP)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: m[0], kind: KINDS[m.findIndex((g, i) => i > 0 && g !== undefined) - 1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

function tokenizeShell(text) {
  const out = [];
  text.split('\n').forEach((line, i, all) => {
    const re = /^(\s*)(\S+)|(--?[A-Za-z][\w-]*)|("(?:\\.|[^"\\])*"|'[^']*')/g;
    let last = 0;
    for (const m of line.matchAll(re)) {
      if (m.index > last) out.push({ text: line.slice(last, m.index) });
      if (m[2] !== undefined) {
        if (m[1]) out.push({ text: m[1] });
        out.push({ text: m[2], kind: 'command' });
      } else out.push({ text: m[0], kind: m[3] ? 'flag' : 'string' });
      last = m.index + m[0].length;
    }
    if (last < line.length) out.push({ text: line.slice(last) });
    if (i < all.length - 1) out.push({ text: '\n' });
  });
  return out;
}

export function highlight(text, language) {
  if (language === 'cpp') return tokenizeCpp(text);
  if (language === 'sh') return tokenizeShell(text);
  return [{ text }];
}

export const TOKEN_CLASS = {
  keyword: 'text-accent',
  string: 'text-mastered',
  comment: 'italic text-fg-subtle',
  number: 'text-gap',
  preproc: 'font-semibold text-fg-muted',
  command: 'font-semibold text-accent',
  flag: 'text-gap',
};

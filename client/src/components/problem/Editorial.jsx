import { useMemo } from 'react';
import { parseEditorial, parseInline } from '../../lib/editorial.js';
import { Button, Panel } from '../../ui/index.jsx';
import { CopyButton, cx } from './bits.jsx';
import { TOKEN_CLASS, highlight } from './highlight.js';

// Smart Editorial Renderer. Plain-text `statement` / `solution` -> typeset blocks.
// SECURITY: content is only ever rendered as React text children (escaped by React). There is
// no dangerouslySetInnerHTML and no markup is built from content, so literal tags like <script>
// in Web Dev Problems appear as text.
//
//   <Editorial text={problem.statement} onUseInput={(input) => ...} />
// `onUseInput` (optional) adds a "Use as input" button to Input examples (code Problems).
export function Editorial({ text, onUseInput }) {
  const blocks = useMemo(() => parseEditorial(text), [text]);
  return (
    <div className="editorial min-w-0 break-words font-serif text-[1.0625rem] leading-[1.7]">
      {blocks.map((block, i) => <Block key={i} block={block} onUseInput={onUseInput} />)}
    </div>
  );
}

function Inline({ text }) {
  return parseInline(text).map((t, i) => (t.type === 'code'
    ? <code key={i} className="break-words rounded bg-raised px-1 py-0.5 text-[0.85em]">{t.text}</code>
    : <span key={i}>{t.text}</span>));
}

const CALLOUT_TONES = {
  checkpoint: { tone: 'neutral', className: 'border-l-4 border-l-accent' },
  'wrong-path': { tone: 'discovery', className: '' },
  alternative: { tone: 'mastered', className: '' },
};

function Block({ block, onUseInput }) {
  switch (block.type) {
    case 'heading':
      return <h3 className="mb-2 mt-7 text-lg">{block.text}</h3>;
    case 'paragraph':
      return <p className="mb-3.5 whitespace-pre-line"><Inline text={block.text} /></p>;
    case 'steps':
      return (
        <ol start={block.start} className="mb-3.5 list-decimal space-y-1.5 pl-6 marker:font-sans marker:text-fg-subtle">
          {block.items.map((item, i) => <li key={i}><Inline text={item} /></li>)}
        </ol>
      );
    case 'list':
      return (
        <ul className="mb-3.5 list-disc space-y-1.5 pl-6 marker:text-fg-subtle">
          {block.items.map((item, i) => <li key={i}><Inline text={item} /></li>)}
        </ul>
      );
    case 'example':
      return <Example block={block} onUseInput={onUseInput} />;
    case 'callout': {
      const { tone, className } = CALLOUT_TONES[block.tone] ?? CALLOUT_TONES.checkpoint;
      return (
        <Panel tone={tone} as="aside" role="note" aria-label={block.label} className={cx('mb-4 py-3 font-sans text-[0.95rem] leading-relaxed', className)}>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.12em] text-fg-muted">{block.label}</p>
          <p className="whitespace-pre-line"><Inline text={block.text} /></p>
        </Panel>
      );
    }
    case 'code':
      return <CodeBlock block={block} />;
    default:
      return null;
  }
}

function Example({ block, onUseInput }) {
  return (
    <div className="mb-4 grid gap-3 font-sans sm:grid-cols-2">
      <ExampleBox title="Input" text={block.input}>
        {onUseInput && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onUseInput(block.input)} aria-label="Use Input example in the runner">Use as input</Button>}
      </ExampleBox>
      <ExampleBox title="Output" text={block.output} />
    </div>
  );
}

function ExampleBox({ title, text, children }) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" aria-label={`${title} example`}>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-2 border-b border-line px-3 py-1 text-xs font-medium uppercase tracking-[0.1em] text-fg-subtle">
        <span>{title}</span>
        <span className="flex items-center">{children}<CopyButton text={text} label={`Copy ${title} example`} /></span>
      </figcaption>
      <pre className="overflow-x-auto px-3 py-2 text-sm leading-relaxed">{text}</pre>
    </figure>
  );
}

function CodeBlock({ block }) {
  const tokens = useMemo(() => highlight(block.text, block.language), [block]);
  const label = block.filename ?? (block.language === 'sh' ? 'Terminal' : block.language === 'cpp' ? 'C++' : 'Code');
  return (
    <figure className="mb-4 min-w-0 overflow-hidden rounded-lg border border-line bg-surface font-sans" aria-label={label}>
      <figcaption className="flex items-center justify-between gap-2 border-b border-line px-3 py-1 text-xs text-fg-subtle">
        <span className="font-mono">{label}</span>
        <CopyButton text={block.text} label={`Copy ${label}`} />
      </figcaption>
      <pre className="overflow-x-auto px-3 py-2 text-[0.8125rem] leading-relaxed"><code>
        {tokens.map((t, i) => (t.kind ? <span key={i} className={TOKEN_CLASS[t.kind]}>{t.text}</span> : t.text))}
      </code></pre>
    </figure>
  );
}

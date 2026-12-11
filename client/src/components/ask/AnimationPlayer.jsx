import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Button } from '../../ui/index.jsx';

const STEP_MS = 1800;

// Plays a checked step script (ADR 0003): one component per building block, the same controls for all.
export function AnimationPlayer({ animation }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const ref = useRef(null);
  const last = animation.steps.length - 1;

  useEffect(() => {
    setStep(0);
    setPlaying(false);
    ref.current?.focus();
  }, [animation]);

  useEffect(() => {
    if (!playing) return undefined;
    if (step >= last) {
      setPlaying(false);
      return undefined;
    }
    const timer = setTimeout(() => setStep((s) => Math.min(s + 1, last)), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, step, last]);

  const go = (to) => {
    setPlaying(false);
    setStep(Math.max(0, Math.min(to, last)));
  };
  const current = animation.steps[step];

  return (
    <section
      ref={ref}
      tabIndex={0}
      aria-label={`Animation: ${animation.title}`}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); go(step + 1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(step - 1); }
      }}
      className="space-y-3 rounded-lg border border-line-strong bg-surface p-3 outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <h3 className="text-base">{animation.title}</h3>
      {animation.block === 'array' && <ArrayBlock step={current} />}
      <p aria-live="polite" className="min-h-10 text-sm">{current.caption}</p>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" aria-label="Previous step" disabled={step === 0} onClick={() => go(step - 1)}><ChevronLeft aria-hidden size={14} /></Button>
        <Button
          size="sm"
          variant="outline"
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => {
            if (!playing && step >= last) setStep(0);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause aria-hidden size={14} /> : <Play aria-hidden size={14} />}
        </Button>
        <Button size="sm" variant="outline" aria-label="Next step" disabled={step === last} onClick={() => go(step + 1)}><ChevronRight aria-hidden size={14} /></Button>
        <span className="ml-auto text-xs text-fg-subtle">Step {step + 1} / {last + 1}</span>
      </div>
    </section>
  );
}

// Cells with their values and indexes; pointer names sit under the cell they point at.
function ArrayBlock({ step }) {
  const highlighted = new Set(step.highlight);
  const names = (i) => Object.entries(step.pointers).filter(([, index]) => index === i).map(([name]) => name);
  return (
    <ol aria-label="Array" className="flex flex-wrap gap-1.5">
      {step.array.map((value, i) => (
        <li key={i} aria-label={`Index ${i}: ${value}${highlighted.has(i) ? ', highlighted' : ''}${names(i).length ? `, ${names(i).join(', ')}` : ''}`} className="flex w-10 flex-col items-center">
          <span className="text-[10px] text-fg-subtle">{i}</span>
          <span className={`flex h-10 w-10 items-center justify-center rounded-md border font-mono text-sm transition-colors duration-300 ${highlighted.has(i) ? 'border-accent bg-accent/20' : 'border-line-strong bg-raised'}`}>
            {value}
          </span>
          <span className="mt-1 min-h-4 text-center font-mono text-[11px] leading-tight text-accent">{names(i).join(' ')}</span>
        </li>
      ))}
    </ol>
  );
}

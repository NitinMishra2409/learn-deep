import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RefreshCw } from 'lucide-react';
import { Button } from '../../ui/index.jsx';
import { BLOCKS } from './blocks/index.js';

const STEP_MS = 1800;

// Plays a checked step script (ADR 0003): one component per building block, the same controls for all.
export function AnimationPlayer({ animation, onRegenerate }) {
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
  // aria-disabled, not disabled: a disabled button drops focus to <body> and the arrow keys stop working.
  // go() clamps, so pressing it at either end does nothing.
  const edge = 'aria-disabled:cursor-not-allowed aria-disabled:opacity-50';
  const current = animation.steps[step];
  const Block = BLOCKS[animation.block];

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
      {Block && <Block step={current} />}
      <p aria-live="polite" className="min-h-10 text-sm">{current.caption}</p>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" aria-label="Previous step" aria-disabled={step === 0} className={edge} onClick={() => go(step - 1)}><ChevronLeft aria-hidden size={14} /></Button>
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
        <Button size="sm" variant="outline" aria-label="Next step" aria-disabled={step === last} className={edge} onClick={() => go(step + 1)}><ChevronRight aria-hidden size={14} /></Button>
        <span className="ml-auto text-xs text-fg-subtle">Step {step + 1} / {last + 1}</span>
        <Button size="sm" variant="outline" onClick={onRegenerate}><RefreshCw aria-hidden size={13} /> Regenerate</Button>
      </div>
    </section>
  );
}

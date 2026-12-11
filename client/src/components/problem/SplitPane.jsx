import { useEffect, useRef, useState } from 'react';
import { PanelLeftOpen } from 'lucide-react';
import { cx } from './bits.jsx';

// Resizable two-pane split (wide layout). The separator is draggable and keyboard operable
// (ArrowLeft / ArrowRight, Home / End). The left pane stays mounted when collapsed so its
// state (e.g. a revealed solution) survives; `collapsed` just hides it.
const KEY = 'learn-deep:problem-split';
const MIN = 25;
const MAX = 75;
const clamp = (n) => Math.min(MAX, Math.max(MIN, n));

const stored = () => {
  const n = Number(localStorage.getItem(KEY));
  return n ? clamp(n) : 46;
};

export function SplitPane({ left, right, collapsed, onExpand, leftLabel }) {
  const [percent, setPercent] = useState(stored);
  const box = useRef(null);
  const dragging = useRef(false);

  useEffect(() => { localStorage.setItem(KEY, String(Math.round(percent))); }, [percent]);

  const move = (clientX) => {
    const rect = box.current.getBoundingClientRect();
    setPercent(clamp(((clientX - rect.left) / rect.width) * 100));
  };

  return (
    <div ref={box} className="flex min-h-0 flex-1">
      <div hidden={collapsed} style={{ width: `${percent}%` }} className="min-w-0 shrink-0 overflow-y-auto px-6 py-5" role="region" aria-label={leftLabel}>
        {left}
      </div>
      {!collapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panes"
          aria-valuemin={MIN}
          aria-valuemax={MAX}
          aria-valuenow={Math.round(percent)}
          tabIndex={0}
          className={cx('w-1.5 shrink-0 cursor-col-resize touch-none border-x border-line bg-surface transition-colors hover:bg-line-strong focus-visible:bg-accent')}
          onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (dragging.current) move(e.clientX); }}
          onPointerUp={(e) => { dragging.current = false; e.currentTarget.releasePointerCapture?.(e.pointerId); }}
          onKeyDown={(e) => {
            const step = { ArrowLeft: -2, ArrowRight: 2 }[e.key];
            if (step) { e.preventDefault(); setPercent((p) => clamp(p + step)); }
            if (e.key === 'Home') { e.preventDefault(); setPercent(MIN); }
            if (e.key === 'End') { e.preventDefault(); setPercent(MAX); }
          }}
        />
      )}
      {collapsed && (
        <button
          type="button"
          className="flex w-9 shrink-0 cursor-pointer items-start justify-center border-r border-line bg-surface pt-3 text-fg-muted hover:text-fg"
          aria-label="Show statement pane"
          onClick={onExpand}
        >
          <PanelLeftOpen aria-hidden size={16} />
        </button>
      )}
      <div className="min-w-0 flex-1 overflow-y-auto px-6 py-5">{right}</div>
    </div>
  );
}

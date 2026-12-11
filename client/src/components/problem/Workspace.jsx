import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Badge, Button, Kbd } from '../../ui/index.jsx';
import { useMediaQuery } from '../../lib/useMediaQuery.js';
import { problemStore, useProblemContext } from '../../state/problemStore.js';
import { useStore } from '../../lib/store.js';
import { AttemptPanel, LightWrongPath } from './AttemptPanel.jsx';
import { HistoryPanel } from './HistoryPanel.jsx';
import { SolutionPanel } from './SolutionPanel.jsx';
import { SplitPane } from './SplitPane.jsx';
import { StatementPanel } from './StatementPanel.jsx';
import { ToolsPanel } from './ToolsPanel.jsx';
import { WorkspaceContext } from './workspaceContext.js';
import { cx } from './bits.jsx';

// The Adaptive Problem Workspace.
//   >= 1024px  resizable two-pane split: Statement / Reference Solution / Past Attempts on the
//              left (Ctrl/Cmd+B collapses it), Attempt notebook + Tools on the right.
//   <  1024px  sticky segmented tabs (Statement, Attempt, Tools, Solution & History) under a
//              compact pinned goal strip; one section at a time, no horizontal overflow.
// Both layouts render the same panels, so state lives in problemStore, not in the layout.
const WIDE = '(min-width: 1024px)';
const COLLAPSED_KEY = 'learn-deep:problem-collapsed';
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD_KEY = isMac ? '⌘' : 'Ctrl';

export function Workspace() {
  const wide = useMediaQuery(WIDE);
  const ctx = useProblemContext();
  const light = Boolean(ctx.lightAttemptId);
  const draftId = useStore(problemStore, (s) => s.wrongPathDraft?.id);
  const [tab, setTab] = useState(light ? 'attempt' : 'statement');
  const rightPane = useRef(null);

  const reveal = useCallback((section) => {
    if (!wide) { setTab(section === 'solution' ? 'solution' : section); return; }
    const target = { attempt: 'attempt-heading', tools: 'tools-heading', statement: 'statement-heading', solution: 'solution-heading' }[section];
    document.getElementById(target)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [wide]);
  const actions = useMemo(() => ({ reveal }), [reveal]);

  // A captured runner failure opens the notebook where its form is.
  useEffect(() => { if (draftId) reveal('attempt'); }, [draftId]); // eslint-disable-line react-hooks/exhaustive-deps

  // "Jump to First Idea" from the Ask Drawer: bring the notebook into view before it takes focus.
  const firstIdeaRequest = useStore(problemStore, (s) => s.firstIdeaFocus);
  useEffect(() => { if (firstIdeaRequest > 0) reveal('attempt'); }, [firstIdeaRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  const attempt = light ? <LightWrongPath /> : <AttemptPanel />;
  return (
    <WorkspaceContext.Provider value={actions}>
      {wide
        ? <WideLayout ctx={ctx} attempt={attempt} light={light} rightPane={rightPane} />
        : <TiledLayout ctx={ctx} attempt={attempt} light={light} tab={tab} setTab={setTab} />}
    </WorkspaceContext.Provider>
  );
}

function TitleBlock({ ctx }) {
  const { problem } = ctx;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <h1 className="min-w-0 truncate text-xl">{problem.title}</h1>
      <Badge>{problem.kind}</Badge>
      {ctx.fresh && <Badge tone="accent">{ctx.attempt ? 'Fresh Problem · Topic History Sealed' : ctx.pastAttempts.length ? 'Fresh Problem · Closed' : 'Fresh Problem'}</Badge>}
    </div>
  );
}

function WideLayout({ ctx, attempt, light, rightPane }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1');
  const toggle = useCallback(() => setCollapsed((c) => !c), []);
  useEffect(() => { localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0'); }, [collapsed]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  return (
    <main id="main" className="flex h-[calc(100dvh-3rem)] flex-col" data-layout="wide">
      <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-2">
        <TitleBlock ctx={ctx} />
        <Button size="sm" variant="ghost" aria-pressed={!collapsed} aria-label="Toggle statement pane" onClick={toggle}>
          {collapsed ? <PanelLeftOpen aria-hidden size={15} /> : <PanelLeftClose aria-hidden size={15} />}
          <span className="hidden xl:inline">Statement</span><Kbd>{MOD_KEY}+B</Kbd>
        </Button>
      </div>
      <SplitPane
        collapsed={collapsed}
        onExpand={toggle}
        leftLabel="Statement and reference"
        left={(
          <div className="space-y-10">
            <StatementPanel />
            <SolutionPanel />
            <HistoryPanel />
          </div>
        )}
        right={(
          <div ref={rightPane} className="space-y-10">
            {attempt}
            {!light && <ToolsPanel />}
          </div>
        )}
      />
    </main>
  );
}

const TABS = [
  { id: 'statement', label: 'Statement' },
  { id: 'attempt', label: 'Attempt' },
  { id: 'tools', label: 'Tools' },
  { id: 'solution', label: 'Solution & History' },
];

function GoalStrip({ ctx, light }) {
  const { gate } = ctx;
  return (
    <div className="flex min-w-0 items-center gap-3 px-3 pt-2 text-xs" aria-label="Goal">
      <span className="shrink-0 text-fg-subtle">Goal</span>
      {light ? (
        <span className="text-fg-muted">Add one Wrong Path to an earlier Attempt</span>
      ) : (
        <ul className="m-0 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 p-0" aria-label="Goal progress">
          {gate.items.map((item) => (
            <li key={item.id} className={cx('flex list-none items-center gap-1', item.done ? 'text-mastered' : 'text-fg-muted')}>
              <span aria-hidden>{item.done ? '✓' : '○'}</span>{item.label}
              <span className="sr-only">{item.done ? '(done)' : '(still needed)'}</span>
            </li>
          ))}
          <li className={cx('list-none', gate.unlocked ? 'text-mastered' : 'text-fg-subtle')}>
            → {gate.unlocked ? 'Solution unlocked' : 'Solution locked'}
          </li>
        </ul>
      )}
    </div>
  );
}

function TiledLayout({ ctx, attempt, light, tab, setTab }) {
  const tabs = light ? TABS.filter((t) => t.id !== 'tools') : TABS;
  const current = tabs.some((t) => t.id === tab) ? tab : 'statement';
  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.id === current);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    setTab(target.id);
    document.getElementById(`tab-${target.id}`)?.focus();
  };
  return (
    <main id="main" className="min-w-0" data-layout="tiled">
      <div className="sticky top-12 z-20 border-b border-line bg-canvas/95 backdrop-blur">
        <div className="min-w-0 px-3 pt-2"><TitleBlock ctx={ctx} /></div>
        <GoalStrip ctx={ctx} light={light} />
        <div role="tablist" aria-label="Workspace sections" className="flex gap-1 overflow-x-auto px-2 pt-2" onKeyDown={onKeyDown}>
          {tabs.map((t) => (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              role="tab"
              type="button"
              aria-selected={current === t.id}
              aria-controls={`panel-${t.id}`}
              tabIndex={current === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={cx(
                'shrink-0 cursor-pointer whitespace-nowrap rounded-t-md border border-b-0 px-3 py-1.5 text-sm font-medium transition-colors',
                current === t.id ? 'border-line bg-surface text-fg' : 'border-transparent text-fg-muted hover:text-fg',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="px-4 py-5">
        <TabPanel id="statement" current={current}><StatementPanel /></TabPanel>
        <TabPanel id="attempt" current={current}>{attempt}</TabPanel>
        {!light && <TabPanel id="tools" current={current}><ToolsPanel /></TabPanel>}
        <TabPanel id="solution" current={current}><div className="space-y-10"><SolutionPanel /><HistoryPanel /></div></TabPanel>
      </div>
    </main>
  );
}

// All panels stay mounted (typing, scroll and a revealed solution survive tab switches); only the current one shows.
function TabPanel({ id, current, children }) {
  return (
    <div id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} hidden={current !== id} className="min-w-0">
      {children}
    </div>
  );
}

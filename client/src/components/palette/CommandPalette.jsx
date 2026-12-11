import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { CornerDownLeft, Search } from 'lucide-react';
import { Badge, Kbd } from '../../ui/index.jsx';
import { useStore } from '../../lib/store.js';
import { buildItems, groupResults, search } from '../../lib/palette.js';
import { toggleTheme, themeStore } from '../../lib/theme.js';
import { activityStore, refreshActivity } from '../../state/activityStore.js';
import { catalogStore, refreshCatalog } from '../../state/catalogStore.js';
import { startLightSession } from '../../state/lightStore.js';
import { paletteStore, setPaletteOpen, togglePalette } from '../../state/paletteStore.js';
import { finishSession, sessionStore, startSession } from '../../state/sessionStore.js';
import { toggleAsk } from '../../state/askStore.js';
import { ApiError } from '../../lib/api.js';

// The global Command Palette. Mounted once in Shell (outside <Routes>) so Ctrl/Cmd+K works on
// every route. A native modal <dialog> gives the focus trap, Escape and focus return to
// whatever was focused before it opened; the search field + results follow the ARIA combobox
// pattern with a listbox popup (focus stays in the field, aria-activedescendant moves).
export function CommandPalette() {
  const ref = useRef(null);
  const open = useStore(paletteStore, (s) => s.open);
  const navigate = useNavigate();
  const pending = useRef(null);

  useEffect(() => {
    const onKey = (event) => {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      togglePalette();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Commands run once the dialog has closed and returned focus, so a command that opens another
  // dialog (Ask) or moves focus (navigation) is not undone by the focus return.
  const afterClose = () => {
    // A late 'close' event must not close a palette that was reopened in the meantime.
    if (!ref.current?.open) setPaletteOpen(false);
    const run = pending.current;
    pending.current = null;
    if (!run) return;
    if (run.to) navigate(run.to);
    else if (run.action === 'toggle-ask') toggleAsk();
    else if (run.action === 'toggle-theme') toggleTheme();
    else if (run.action === 'finish-session') finishSession();
    else if (run.action === 'start-session') startSession(run.track, 'full');
  };

  const choose = (run) => {
    pending.current = run;
    setPaletteOpen(false);
  };

  return (
    <dialog
      ref={ref}
      aria-label="Command Palette"
      onCancel={() => setPaletteOpen(false)}
      onClose={afterClose}
      onClick={(e) => { if (e.target === e.currentTarget) setPaletteOpen(false); }}
      className="palette m-auto mt-[12vh] max-h-[min(34rem,76dvh)] w-[min(38rem,calc(100vw-1.5rem))] max-w-none overflow-hidden rounded-xl border border-line-strong bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/50"
    >
      {open && <PaletteBody onChoose={choose} />}
    </dialog>
  );
}

function PaletteBody({ onChoose }) {
  const id = useId();
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const tracks = useStore(catalogStore, (s) => s.tracks);
  const activity = useStore(activityStore);
  const activeSession = useStore(sessionStore, (s) => s.activeSession);
  const theme = useStore(themeStore, (s) => s.theme);

  // Re-read Tracks and learner activity on every open. Problems are only offered after that
  // fresh read, so a Problem that became locked or sealed since the last visit never shows.
  useEffect(() => {
    let live = true;
    Promise.all([refreshCatalog(), refreshActivity()]).finally(() => live && setLoaded(true));
    return () => { live = false; };
  }, []);

  const items = useMemo(() => buildItems({
    tracks,
    topics: activity.topics,
    problems: activity.problems,
    problemsReady: loaded && activity.status === 'ready',
    activeSession,
    theme,
  }), [tracks, activity.topics, activity.problems, activity.status, loaded, activeSession, theme]);

  const groups = useMemo(() => groupResults(search(items, query)), [items, query]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const current = flat[Math.min(active, flat.length - 1)];
  const optionId = (item) => `${id}-${item.id}`;

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    if (current) document.getElementById(optionId(current))?.scrollIntoView?.({ block: 'nearest' });
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function choose(item) {
    if (busy) return;
    if (item.run.action !== 'start-light') return onChoose(item.run);
    setBusy(true);
    setError(null);
    try {
      const task = await startLightSession();
      // A Depth Check opens its focus drawer on Today; a Wrong Path task opens that Attempt.
      onChoose({ to: task.kind === 'wrong-path' ? task.href : '/' });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409
        ? 'A Session is already running. Finish it before starting a Light Session.'
        : err.message);
      setBusy(false);
    }
  }

  const onKeyDown = (event) => {
    const last = flat.length - 1;
    if (event.key === 'Escape') {
      event.stopPropagation(); // the dialog closes itself; keep other Escape handlers out of it
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flat.length) setActive((a) => (a >= last ? 0 : a + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flat.length) setActive((a) => (a <= 0 ? last : a - 1));
    } else if (event.key === 'Home' && event.ctrlKey) {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End' && event.ctrlKey) {
      event.preventDefault();
      setActive(Math.max(last, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (current) choose(current);
    }
  };

  const loadingProblems = !loaded && query.trim().length > 0;
  return (
    <div className="flex max-h-[inherit] flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3">
        <Search aria-hidden size={16} className="shrink-0 text-fg-subtle" />
        <input
          ref={inputRef}
          autoFocus
          role="combobox"
          aria-label="Search commands, Problems, Topics and Tracks"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={current ? optionId(current) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder="Search Problems, Topics, Tracks and actions…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          className="h-12 min-w-0 flex-1 border-0 bg-transparent text-base text-fg outline-none placeholder:text-fg-subtle"
        />
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-1.5">
        <div id={`${id}-list`} role="listbox" aria-label="Results">
          {groups.map((g) => (
            <div key={g.group} role="group" aria-labelledby={`${id}-g-${g.group}`}>
              <div id={`${id}-g-${g.group}`} className="px-2.5 pb-1 pt-2 text-xs font-medium uppercase tracking-[0.12em] text-fg-subtle">{g.group}</div>
              {g.items.map((item) => {
                const selected = item === current;
                return (
                  <div
                    key={item.id}
                    id={optionId(item)}
                    role="option"
                    aria-selected={selected}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={() => { const i = flat.indexOf(item); if (i !== active) setActive(i); }}
                    onClick={() => choose(item)}
                    className={`flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm ${selected ? 'bg-raised text-fg' : 'text-fg-muted'}`}
                  >
                    <span className="min-w-0 flex-1 truncate text-fg">{item.label}</span>
                    {item.badge && <Badge tone={item.badge === 'Fresh' ? 'accent' : 'neutral'}>{item.badge}</Badge>}
                    {item.hint && <span className="hidden min-w-0 max-w-[45%] shrink-0 truncate text-xs text-fg-subtle sm:inline">{item.hint}</span>}
                    {selected && <CornerDownLeft aria-hidden size={13} className="shrink-0 text-fg-subtle" />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {flat.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-fg-muted">{loadingProblems ? 'Loading…' : `No matches for “${query.trim()}”.`}</p>
        )}
        {error && <p role="alert" className="px-3 py-2 text-sm text-gap">{error}</p>}
      </div>
      <p role="status" className="sr-only">{flat.length === 0 ? 'No results' : `${flat.length} result${flat.length === 1 ? '' : 's'}`}</p>
      <div className="hidden items-center gap-3 border-t border-line px-3 py-2 text-xs text-fg-subtle sm:flex" aria-hidden>
        <span><Kbd>↑</Kbd> <Kbd>↓</Kbd> to move</span>
        <span><Kbd>Enter</Kbd> to open</span>
        <span><Kbd>Esc</Kbd> to close</span>
      </div>
    </div>
  );
}

import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BookOpenCheck, MessageCircleQuestion, ChevronRight, Flame, Moon, Play, Search, Square, Sun } from 'lucide-react';
import { Badge, Button, Kbd } from '../ui/index.jsx';
import { useCurrentCrumbs } from './crumbs.jsx';
import { catalogStore } from '../state/catalogStore.js';
import { dismissNotice, finishSession, sessionStore, startSession } from '../state/sessionStore.js';
import { useStore } from '../lib/store.js';
import { useNow } from '../lib/useNow.js';
import { targetMinutes, timerState } from '../lib/timer.js';
import { themeStore, toggleTheme } from '../lib/theme.js';
import { askStore, toggleAsk } from '../state/askStore.js';
import { paletteStore, togglePalette } from '../state/paletteStore.js';
import { MOD_KEY } from '../lib/platform.js';

// The Persistent Global Top Bar. It lives in Shell, outside <Routes>, so it stays mounted
// across every route change. To add a global action later (Ask drawer, Command Palette),
// render another control inside the "actions" cluster below.
export function TopBar() {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur">
      <div className="mx-auto flex h-12 w-full max-w-[110rem] items-center gap-3 px-3 sm:px-4">
        <Link to="/" className="flex shrink-0 items-center gap-2 font-serif text-base font-semibold no-underline" aria-label="Learn Deep, go to Today">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm bg-accent" />
          <span className="hidden sm:inline">Learn Deep</span>
        </Link>
        <Breadcrumbs />
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2" data-slot="actions">
          <PaletteButton />
          <AskButton />
          <SessionControl />
          <StreakBadge />
          <ReviewBadge />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

function Breadcrumbs() {
  const crumbs = useCurrentCrumbs();
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center gap-1 text-sm text-fg-muted">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={i} className="flex min-w-0 items-center gap-1">
              {i > 0 && <ChevronRight aria-hidden size={14} className="shrink-0 text-fg-subtle" />}
              {crumb.to && !last
                ? <Link to={crumb.to} className="truncate no-underline hover:text-fg">{crumb.label}</Link>
                : <span className={last ? 'truncate text-fg' : 'truncate'} aria-current={last ? 'page' : undefined}>{crumb.label}</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function PaletteButton() {
  const open = useStore(paletteStore, (s) => s.open);
  return (
    <Button size="sm" variant="outline" className="px-2 lg:px-2.5" onClick={togglePalette} aria-label="Command Palette" aria-haspopup="dialog" aria-expanded={open} aria-keyshortcuts="Control+K Meta+K" title={`Command Palette (${MOD_KEY}+K)`}>
      <Search aria-hidden size={15} /> <span className="hidden lg:inline"><Kbd>{MOD_KEY}+K</Kbd></span>
    </Button>
  );
}

function AskButton() {
  const open = useStore(askStore, (s) => s.open);
  return (
    <Button size="sm" variant="outline" className="px-2 md:px-3.5" onClick={toggleAsk} aria-label="Ask" aria-haspopup="dialog" aria-expanded={open} aria-keyshortcuts="Control+J Meta+J" title="Ask (Ctrl/Cmd+J)">
      <MessageCircleQuestion aria-hidden size={15} /> <span className="hidden md:inline">Ask</span>
    </Button>
  );
}

function StreakBadge() {
  const streak = useStore(sessionStore, (s) => s.streak);
  return (
    <span className="tnum flex items-center gap-1 text-sm text-fg-muted" title="Days in a row with a Session">
      <Flame aria-hidden size={15} className={streak > 0 ? 'text-discovery' : 'text-fg-subtle'} />
      {streak}<span className="max-md:sr-only">-day streak</span>
    </span>
  );
}

function ReviewBadge() {
  const count = useStore(catalogStore, (s) => s.reviewCount);
  const followUps = useStore(catalogStore, (s) => s.followUpCount);
  return (
    <Link
      to="/review"
      aria-label={`Review: ${count} unreviewed Attempts${followUps > 0 ? `, ${followUps} Tutor Notes follow-up${followUps === 1 ? '' : 's'} pending` : ''}`}
      title={followUps > 0 ? `${followUps} Tutor Notes follow-up${followUps === 1 ? '' : 's'} pending` : undefined}
      className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm text-fg-muted no-underline hover:bg-raised hover:text-fg"
    >
      <BookOpenCheck aria-hidden size={15} />
      <Badge tone={count > 0 ? 'accent' : 'neutral'}>{count}</Badge>
      {followUps > 0 && <span data-testid="follow-up-dot" aria-hidden className="-ml-0.5 h-2 w-2 shrink-0 rounded-full bg-discovery" />}
    </Link>
  );
}

function ThemeToggle() {
  const theme = useStore(themeStore, (s) => s.theme);
  const dark = theme === 'dark';
  return (
    <Button variant="ghost" size="sm" onClick={toggleTheme} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} title={dark ? 'Warm Paper (light)' : 'Warm Obsidian (dark)'}>
      {dark ? <Sun aria-hidden size={16} /> : <Moon aria-hidden size={16} />}
    </Button>
  );
}

// Start / countdown / overtime / finish. All state is in sessionStore (server-backed).
function SessionControl() {
  const { status, activeSession, notice } = useStore(sessionStore);
  const tracks = useStore(catalogStore, (s) => s.tracks);

  // Fade the "saved" confirmation out; conflicts and errors stay until dismissed.
  useEffect(() => {
    if (notice?.kind !== 'finished') return undefined;
    const id = setTimeout(dismissNotice, 8000);
    return () => clearTimeout(id);
  }, [notice]);

  if (status === 'loading') return <span className="h-8 w-28" aria-hidden />;
  return (
    <div className="flex items-center gap-2">
      {notice && (
        <span role="status" className={`hidden text-sm md:inline ${notice.kind === 'finished' ? 'text-mastered' : 'text-gap'}`}>
          {notice.text}
        </span>
      )}
      {activeSession
        ? <RunningSession session={activeSession} trackTitle={tracks.find((t) => t.id === activeSession.track)?.title ?? activeSession.track} />
        : <StartSession />}
    </div>
  );
}

function RunningSession({ session, trackTitle }) {
  const offsetMs = useStore(sessionStore, (s) => s.offsetMs);
  const now = useNow(1000);
  const timer = timerState(session, now, offsetMs);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <Badge tone="neutral" className="hidden sm:inline-flex" title={`${targetMinutes(session.kind)}-minute ${session.kind === 'light' ? 'Light ' : ''}Session`}>{trackTitle}</Badge>
      {/* Quiet by design: no live updates each second, no focus changes, no dialogs. */}
      <span
        role="timer"
        aria-live="off"
        aria-label="Session timer"
        className={`tnum font-mono text-sm font-medium ${timer.overtime ? 'text-mastered' : 'text-fg'}`}
      >
        {timer.label}
      </span>
      <span role="status" className="sr-only">{timer.overtime ? 'Session time is up. Finish when you are ready.' : ''}</span>
      <Button
        size="sm"
        variant={timer.overtime ? 'primary' : 'outline'}
        disabled={busy}
        onClick={async () => { setBusy(true); try { await finishSession(); } finally { setBusy(false); } }}
      >
        <Square aria-hidden size={13} /> Finish Session
      </Button>
    </div>
  );
}

function StartSession() {
  const tracks = useStore(catalogStore, (s) => s.tracks);
  const suggested = useStore(sessionStore, (s) => s.suggested);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const id = useId();
  const selected = choice || suggested.find((t) => tracks.some((x) => x.id === t)) || tracks[0]?.id || '';

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (event.type === 'keydown' && event.key !== 'Escape') return;
      if (event.type === 'mousedown' && ref.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('mousedown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('mousedown', close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <Button size="sm" variant="primary" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <Play aria-hidden size={13} /> Start Session
      </Button>
      {open && (
        <div id={id} role="group" aria-label="Start a Session" className="absolute right-0 top-full z-40 mt-2 w-72 rounded-lg border border-line-strong bg-raised p-3 shadow-xl">
          <label htmlFor={`${id}-track`} className="mb-1 block text-xs font-medium uppercase tracking-wide text-fg-subtle">Track</label>
          <select
            id={`${id}-track`}
            value={selected}
            onChange={(event) => setChoice(event.target.value)}
            className="mb-3 h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm text-fg"
          >
            {tracks.map((track) => (
              <option key={track.id} value={track.id}>{track.title}{suggested[0] === track.id ? ' (suggested today)' : ''}</option>
            ))}
          </select>
          <Button
            variant="primary"
            className="w-full"
            disabled={!selected || busy}
            onClick={async () => {
              setBusy(true);
              try { await startSession(selected, 'full'); setOpen(false); } finally { setBusy(false); }
            }}
          >
            Start 25-minute Session
          </Button>
        </div>
      )}
    </div>
  );
}

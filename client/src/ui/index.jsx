// Base layout primitives and atoms for the Editorial IDE. Later screens compose these
// instead of writing one-off Tailwind: they carry the hairline borders, tonal colour roles
// (see styles/index.css) and editorial spacing. Purely presentational, no data fetching.

const cx = (...parts) => parts.filter(Boolean).join(' ');

// Centered reading page under the Top Bar. `wide` for dashboards, default for prose.
export function Page({ wide = false, className, children }) {
  return (
    <main id="main" className={cx('mx-auto w-full px-4 py-8 sm:px-6', wide ? 'max-w-6xl' : 'max-w-3xl', className)}>
      {children}
    </main>
  );
}

export function PageHeader({ eyebrow, title, children }) {
  return (
    <header className="mb-6">
      {eyebrow && <p className="mb-1 text-xs font-medium uppercase tracking-[0.14em] text-fg-subtle">{eyebrow}</p>}
      <h1>{title}</h1>
      {children && <p className="mt-2 text-fg-muted">{children}</p>}
    </header>
  );
}

// Hairline-bordered surface. `tone` tints it for roles: discovery, mastered, gap, fail.
const PANEL_TONES = {
  neutral: 'border-line bg-surface',
  discovery: 'border-discovery/40 bg-discovery-soft',
  mastered: 'border-mastered/40 bg-mastered-soft',
  gap: 'border-gap/40 bg-gap-soft',
  fail: 'border-fail/40 bg-fail-soft',
};
export function Panel({ tone = 'neutral', as: Tag = 'section', className, children, ...rest }) {
  return <Tag className={cx('rounded-lg border p-4', PANEL_TONES[tone], className)} {...rest}>{children}</Tag>;
}

const BADGE_TONES = {
  neutral: 'border-line text-fg-muted',
  accent: 'border-accent/50 text-accent',
  discovery: 'border-discovery/50 bg-discovery-soft text-discovery',
  mastered: 'border-mastered/50 bg-mastered-soft text-mastered',
  gap: 'border-gap/50 bg-gap-soft text-gap',
  fail: 'border-fail/50 bg-fail-soft text-fail',
};
export function Badge({ tone = 'neutral', className, children, ...rest }) {
  return (
    <span className={cx('tnum inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium', BADGE_TONES[tone], className)} {...rest}>
      {children}
    </span>
  );
}

const BUTTON_VARIANTS = {
  primary: 'border-transparent bg-accent text-accent-fg hover:brightness-110',
  outline: 'border-line-strong bg-transparent text-fg hover:bg-raised',
  ghost: 'border-transparent bg-transparent text-fg-muted hover:bg-raised hover:text-fg',
};
const BUTTON_SIZES = { sm: 'h-8 px-2.5 text-sm', md: 'h-9 px-3.5 text-sm' };
export function Button({ variant = 'outline', size = 'md', className, type = 'button', ...rest }) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border font-medium transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className,
      )}
      {...rest}
    />
  );
}

export function Kbd({ children }) {
  return <kbd className="rounded border border-line-strong bg-raised px-1 text-[11px] text-fg-muted">{children}</kbd>;
}

// A screen owned by a later ticket: keeps the route real and the shell testable today.
export function ComingSoon({ owner, children }) {
  return (
    <Panel className="border-dashed text-fg-muted">
      <p className="text-sm">{children}</p>
      {owner && <p className="mt-2 text-xs text-fg-subtle">Built in {owner}.</p>}
    </Panel>
  );
}

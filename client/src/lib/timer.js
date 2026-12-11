// Pure Session-timer maths, shared by the Top Bar and unit-tested under node:test.
// All times are epoch milliseconds. `offsetMs` is (server clock - client clock), measured
// when the Session was read from the server, so the countdown is exact even if the
// browser clock is wrong, and survives reloads because `startedAt` comes from the server.

export const SESSION_MINUTES = { full: 25, light: 15 };

export function targetMinutes(kind) {
  return SESSION_MINUTES[kind] ?? SESSION_MINUTES.full;
}

// -> { overtime, remainingSeconds, overtimeMinutes, label }
//   before the target:  label "24:59"
//   at/after the target: label "25:00 ✓ · +Xm" (X whole minutes of overtime)
export function timerState(session, clientNow, offsetMs = 0) {
  const target = targetMinutes(session.kind);
  const elapsedMs = Math.max(0, clientNow + offsetMs - new Date(session.startedAt).getTime());
  const totalMs = target * 60_000;
  if (elapsedMs >= totalMs) {
    const overtimeMinutes = Math.floor((elapsedMs - totalMs) / 60_000);
    return { overtime: true, remainingSeconds: 0, overtimeMinutes, label: `${target}:00 ✓ · +${overtimeMinutes}m` };
  }
  const remainingSeconds = Math.ceil((totalMs - elapsedMs) / 1000);
  return { overtime: false, remainingSeconds, overtimeMinutes: 0, label: formatClock(remainingSeconds) };
}

export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

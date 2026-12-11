import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadContent } from './content.js';
import { LearnerError, updateJson } from './learner.js';
import { json, readBody } from './http.js';

const KINDS = ['full', 'light'];

// Session routes. Returns false when the request is not ours.
// Session log: data/sessions.json, a JSON list of
// { id, date: 'YYYY-MM-DD' (local), track, kind: 'full' | 'light', minutes }.
// `minutes` is null until the Session is finished. At most one Session is
// unfinished at a time: starting another is refused with 409 (see ActiveSessionError).
export async function handleSessions(req, res, root, now) {
  const path = new URL(req.url, 'http://localhost').pathname;
  const logFile = join(root, 'data', 'sessions.json');

  if (req.method === 'POST' && path === '/api/sessions') {
    const { track, kind } = await readBody(req);
    if (!KINDS.includes(kind)) return json(res, 400, { error: `kind must be one of ${KINDS.join(', ')}` });
    const { tracks } = await loadContent(join(root, 'content'));
    if (!tracks.some((t) => t.id === track)) return json(res, 400, { error: `unknown Track "${track}"` });
    const session = await startSessionOrRefuse(res, root, track, kind, now);
    return session && json(res, 201, session);
  }

  const finish = req.method === 'POST' && path.match(/^\/api\/sessions\/([\w-]+)\/finish$/);
  if (finish) {
    let found;
    await updateLog(logFile, (log) => {
      found = log.find((s) => s.id === finish[1]);
      if (!found || found.minutes !== null) return;
      found.minutes = Math.round((now() - new Date(found.startedAt)) / 60000);
      delete found.startedAt;
    });
    if (!found) return json(res, 404, { error: 'no such Session' });
    return json(res, 200, found);
  }

  if (req.method === 'GET' && path === '/api/today') {
    const today = now();
    const { tracks } = await loadContent(join(root, 'content'));
    const log = await readLog(logFile);
    return json(res, 200, {
      date: localDate(today),
      // Server clock, so the client can show exact remaining time despite clock skew.
      now: today.toISOString(),
      streak: streak(log, today),
      suggested: suggest(tracks, today),
      // Weekly rhythm: week[0..6] (Monday first) are the Track ids suggested each day.
      weekday: (today.getDay() + 6) % 7,
      week: Array.from({ length: 7 }, (_, day) => suggest(tracks, day)),
      activeSession: activeSession(log),
    });
  }

  return false;
}

// Refused start: a Session is already unfinished. `details.activeSession` lets the
// client adopt it instead of showing a bare error.
export class ActiveSessionError extends LearnerError {
  constructor(active) {
    super(409, 'A Session is already running; finish it before starting another');
    this.activeSession = active;
  }
}

// Starts a Session, or answers 409 { error, activeSession } and returns null.
export async function startSessionOrRefuse(res, root, track, kind, now) {
  try {
    return await startSession(root, track, kind, now);
  } catch (err) {
    if (!(err instanceof ActiveSessionError)) throw err;
    json(res, 409, { error: err.message, activeSession: err.activeSession });
    return null;
  }
}

// Throws ActiveSessionError if an unfinished Session exists; the check and the
// append happen in one queued log update, so concurrent starts cannot both win.
export async function startSession(root, track, kind, now) {
  const started = now();
  const session = { id: randomUUID(), date: localDate(started), track, kind, minutes: null, startedAt: started.toISOString() };
  await updateLog(join(root, 'data', 'sessions.json'), (log) => {
    const active = activeSession(log);
    if (active) throw new ActiveSessionError(active);
    log.push(session);
  });
  return session;
}

// The unfinished Session as { id, date, track, kind, startedAt }, or null.
// Legacy entries without startedAt cannot be timed, so they never block a start.
export function activeSession(log) {
  const open = log.find((s) => s.minutes === null && s.startedAt);
  return open ? { id: open.id, date: open.date, track: open.track, kind: open.kind, startedAt: open.startedAt } : null;
}

// Weekly rhythm from Track weights. Tracks with weight > 0, heaviest first
// (ties by id), each take `weight` days in a row starting Monday; the cycle
// repeats if the weights don't add up to 7. Weight-0 Tracks share the days
// of the heaviest Track. DSA 4, Web Dev 2, Dev Tools 1, Maths 0 gives
// Mon-Thu DSA + Maths, Fri-Sat Web Dev, Sun Dev Tools.
function suggest(tracks, weekdayOrDate) {
  const day = typeof weekdayOrDate === 'number' ? weekdayOrDate : (weekdayOrDate.getDay() + 6) % 7; // Monday = 0
  const ranked = tracks.filter((t) => t.weight > 0).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
  const slots = ranked.flatMap((t) => Array(Math.round(t.weight)).fill(t.id));
  if (!slots.length) return [];
  const id = slots[day % slots.length];
  const sharing = id === ranked[0].id ? tracks.filter((t) => t.weight === 0).map((t) => t.id) : [];
  return [id, ...sharing];
}

// "Never zero": days with a finished Session or a started Light Session.
// Today without a Session yet doesn't break it; the day isn't over.
function streak(log, today) {
  const days = new Set(log.filter((s) => s.kind === 'light' || s.minutes !== null).map((s) => s.date));
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!days.has(localDate(day))) day.setDate(day.getDate() - 1);
  let count = 0;
  for (; days.has(localDate(day)); day.setDate(day.getDate() - 1)) count++;
  return count;
}

export async function readLog(logFile) {
  try {
    return JSON.parse(await readFile(logFile, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err; // a broken log must not be silently overwritten
  }
}

function updateLog(logFile, change) {
  return updateJson(logFile, (log) => {
    change(log);
    return log;
  }, []);
}

export function localDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

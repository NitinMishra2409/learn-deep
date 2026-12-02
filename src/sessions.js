import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadContent } from './content.js';

const KINDS = ['full', 'light'];

// Session routes. Returns false when the request is not ours.
// Session log: data/sessions.json, a JSON list of
// { id, date: 'YYYY-MM-DD' (local), track, kind: 'full' | 'light', minutes }.
// `minutes` is null until the Session is finished.
export async function handleSessions(req, res, root, now) {
  const logFile = join(root, 'data', 'sessions.json');

  if (req.method === 'POST' && req.url === '/api/sessions') {
    const { track, kind } = await readBody(req);
    if (!KINDS.includes(kind)) return json(res, 400, { error: `kind must be one of ${KINDS.join(', ')}` });
    const { tracks } = await loadContent(join(root, 'content'));
    if (!tracks.some((t) => t.id === track)) return json(res, 400, { error: `unknown Track "${track}"` });
    const session = await startSession(root, track, kind, now);
    return json(res, 201, session);
  }

  const finish = req.method === 'POST' && req.url.match(/^\/api\/sessions\/([\w-]+)\/finish$/);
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

  if (req.method === 'GET' && req.url === '/api/today') {
    const today = now();
    const { tracks } = await loadContent(join(root, 'content'));
    return json(res, 200, {
      date: localDate(today),
      streak: streak(await readLog(logFile), today),
      suggested: suggest(tracks, today),
    });
  }

  return false;
}

export async function startSession(root, track, kind, now) {
  const started = now();
  const session = { id: randomUUID(), date: localDate(started), track, kind, minutes: null, startedAt: started.toISOString() };
  await updateLog(join(root, 'data', 'sessions.json'), (log) => log.push(session));
  return session;
}

// Weekly rhythm from Track weights. Tracks with weight > 0, heaviest first
// (ties by id), each take `weight` days in a row starting Monday; the cycle
// repeats if the weights don't add up to 7. Weight-0 Tracks share the days
// of the heaviest Track. DSA 4, Web Dev 2, Dev Tools 1, Maths 0 gives
// Mon-Thu DSA + Maths, Fri-Sat Web Dev, Sun Dev Tools.
function suggest(tracks, today) {
  const ranked = tracks.filter((t) => t.weight > 0).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
  const slots = ranked.flatMap((t) => Array(Math.round(t.weight)).fill(t.id));
  if (!slots.length) return [];
  const id = slots[((today.getDay() + 6) % 7) % slots.length]; // Monday = 0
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

// One write at a time, and each write is atomic (temp file + rename),
// so a crash or two quick clicks never corrupt the log.
let queue = Promise.resolve();
function updateLog(logFile, change) {
  const run = queue.then(async () => {
    const log = await readLog(logFile);
    change(log);
    const tmp = `${logFile}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(log, null, 2) + '\n');
    await rename(tmp, logFile);
  });
  queue = run.catch(() => {});
  return run;
}

export function localDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function readBody(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  try {
    return JSON.parse(text || '{}');
  } catch {
    return {};
  }
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

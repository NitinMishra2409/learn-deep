import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startServer } from './harness.js';

// A fake clock the test can move. Local time, like the app.
function clock(start) {
  let t = new Date(start).getTime();
  const now = () => new Date(t);
  now.set = (when) => { t = new Date(when).getTime(); };
  return now;
}

test('a Session is started, finished and logged to the session file', async (t) => {
  const now = clock('2026-12-07T09:00:00');
  const app = await startServer({ now });
  t.after(app.close);

  const started = await app.post('/api/sessions?x=1', { track: 'dsa', kind: 'full' });
  assert.equal(started.status, 201);
  const { id } = await started.json();

  now.set('2026-12-07T09:25:00');
  assert.equal((await app.post(`/api/sessions/${id}/finish?x=1`)).status, 200);

  const log = JSON.parse(await readFile(join(app.root, 'data/sessions.json'), 'utf8'));
  assert.deepEqual(log, [{ id, date: '2026-12-07', track: 'dsa', kind: 'full', minutes: 25 }]);
});

test('a Session starts on a clean checkout without data/', async (t) => {
  const app = await startServer({ setup: (root) => rm(join(root, 'data'), { recursive: true }) });
  t.after(app.close);
  assert.equal((await app.post('/api/sessions', { track: 'dsa', kind: 'full' })).status, 201);
});

test('a Track that does not exist, or an unknown kind, is refused', async (t) => {
  const app = await startServer();
  t.after(app.close);
  assert.equal((await app.post('/api/sessions', { track: 'nope', kind: 'full' })).status, 400);
  assert.equal((await app.post('/api/sessions', { track: 'dsa', kind: 'long' })).status, 400);
  assert.equal((await app.post('/api/sessions/missing/finish')).status, 404);
});

const logged = (date, kind = 'full', minutes = 25) => ({ id: date + kind, date, track: 'dsa', kind, minutes });

test('the streak counts days in a row with a finished Session or Light Session', async (t) => {
  const app = await startServer({ now: clock('2026-12-07T20:00:00') });
  t.after(app.close);
  await writeFile(join(app.root, 'data/sessions.json'), JSON.stringify([
    logged('2026-12-01'), // cut off by the gap on 12-02
    logged('2026-12-03'),
    logged('2026-12-04', 'light', 10),
    logged('2026-12-05'),
    logged('2026-12-05'), // two on one day still count once
    { ...logged('2026-12-06'), minutes: null }, // started, never finished: not counted
    logged('2026-12-06', 'light', 12),
  ]));
  // Nothing today (12-07) yet, but the day is not over, so the streak holds.
  assert.equal((await app.getJson('/api/today')).streak, 4);

  const { id } = await (await app.post('/api/sessions', { track: 'dsa', kind: 'light' })).json();
  await app.post(`/api/sessions/${id}/finish`);
  assert.equal((await app.getJson('/api/today')).streak, 5);
});

test("today's suggested Track follows the weekly rhythm from Track weights", async (t) => {
  const now = clock('2026-12-07T09:00:00'); // a Monday
  const app = await startServer({ now });
  t.after(app.close);
  // Fixture: DSA weight 4, Maths weight 0. Add Web Dev 2 and Dev Tools 1.
  for (const [id, title, weight] of [['web-dev', 'Web Dev', 2], ['dev-tools', 'Dev Tools', 1]]) {
    await mkdir(join(app.root, 'content', id));
    await writeFile(join(app.root, 'content', id, 'track.json'), JSON.stringify({ title, weight }));
  }
  const week = [];
  for (let day = 7; day <= 14; day++) {
    now.set(`2026-12-${String(day).padStart(2, '0')}T09:00:00`);
    week.push((await app.getJson('/api/today')).suggested);
  }
  const dsaDay = ['dsa', 'maths']; // Maths (weight 0) shares DSA days
  assert.deepEqual(week, [dsaDay, dsaDay, dsaDay, dsaDay, ['web-dev'], ['web-dev'], ['dev-tools'], dsaDay]);
});

test('any Track can be picked, not only the suggested one', async (t) => {
  const app = await startServer({ now: clock('2026-12-11T09:00:00') }); // Friday: not a DSA day
  t.after(app.close);
  assert.equal((await app.post('/api/sessions', { track: 'maths', kind: 'full' })).status, 201);
});

test('the streak is zero after a missed day, and with no log at all', async (t) => {
  const app = await startServer({ now: clock('2026-12-07T08:00:00') });
  t.after(app.close);
  assert.equal((await app.getJson('/api/today')).streak, 0);
  await writeFile(join(app.root, 'data/sessions.json'), JSON.stringify([logged('2026-12-05')]));
  assert.equal((await app.getJson('/api/today')).streak, 0);
});

test('GET /api/today reports the unfinished Session, and null once it is finished', async (t) => {
  const now = clock('2026-12-07T09:00:00');
  const app = await startServer({ now });
  t.after(app.close);
  let today = await app.getJson('/api/today');
  assert.equal(today.activeSession, null);
  assert.equal(today.now, now().toISOString());

  const started = await (await app.post('/api/sessions', { track: 'dsa', kind: 'full' })).json();
  now.set('2026-12-07T09:10:00');
  today = await app.getJson('/api/today?x=1');
  assert.deepEqual(today.activeSession, {
    id: started.id, date: '2026-12-07', track: 'dsa', kind: 'full', startedAt: started.startedAt,
  });

  await app.post(`/api/sessions/${started.id}/finish`);
  assert.equal((await app.getJson('/api/today')).activeSession, null);
});

test('starting a Session while one is unfinished is refused with the active Session, and nothing is logged', async (t) => {
  const app = await startServer({ now: clock('2026-12-07T09:00:00') });
  t.after(app.close);
  const first = await (await app.post('/api/sessions', { track: 'dsa', kind: 'full' })).json();

  const second = await app.post('/api/sessions', { track: 'maths', kind: 'full' });
  assert.equal(second.status, 409);
  const body = await second.json();
  assert.match(body.error, /already running/);
  assert.equal(body.activeSession.id, first.id);
  assert.equal(body.activeSession.track, 'dsa');

  // A Light Session counts too, in either order.
  assert.equal((await app.post('/api/sessions', { track: 'dsa', kind: 'light' })).status, 409);
  assert.equal(JSON.parse(await readFile(join(app.root, 'data/sessions.json'), 'utf8')).length, 1);

  await app.post(`/api/sessions/${first.id}/finish`);
  assert.equal((await app.post('/api/sessions', { track: 'maths', kind: 'full' })).status, 201);
});

test('a Light Session is refused while a full Session is unfinished', async (t) => {
  const app = await startServer({
    now: clock('2026-12-07T09:00:00'),
    setup: (root) => writeFile(join(root, 'content/dsa/loops/topic.json'), JSON.stringify({
      title: 'Loops', order: 1, depth: [{ id: 'why', question: 'Why loops?' }],
    })),
  });
  t.after(app.close);
  await app.post('/api/sessions', { track: 'dsa', kind: 'full' });
  const light = await app.post('/api/light');
  assert.equal(light.status, 409);
  assert.ok((await light.json()).activeSession);
});

test('an old unfinished entry without a start time never blocks a new Session', async (t) => {
  const app = await startServer({ now: clock('2026-12-07T09:00:00') });
  t.after(app.close);
  await writeFile(join(app.root, 'data/sessions.json'), JSON.stringify([{ ...logged('2026-12-01'), minutes: null }]));
  assert.equal((await app.getJson('/api/today')).activeSession, null);
  assert.equal((await app.post('/api/sessions', { track: 'dsa', kind: 'full' })).status, 201);
});

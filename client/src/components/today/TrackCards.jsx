import { Link } from 'react-router';
import { Badge, Panel } from '../../ui/index.jsx';
import { DAYS, trackSummary } from '../../lib/launchpad.js';

// One card per Track: Mon-Sun schedule dots, Mastered / Total Topics, and the Current
// Topic's Breadth Check and Depth Check progress. Topic lists live on the Track page.
export function TrackCards({ tracks, topics, week, weekday, suggested }) {
  return (
    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {tracks.map((track) => <TrackCard key={track.id} track={track} topics={topics} week={week} weekday={weekday} today={suggested.includes(track.id)} />)}
    </section>
  );
}

function TrackCard({ track, topics, week, weekday, today }) {
  const s = trackSummary(track, topics);
  return (
    <Panel aria-labelledby={`track-${track.id}`} className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <h2 id={`track-${track.id}`} className="text-lg"><Link to={`/tracks/${track.id}`} className="no-underline hover:underline">{track.title}</Link></h2>
        {today && <Badge tone="accent">Today</Badge>}
      </div>
      <WeeklyRhythm trackId={track.id} week={week} weekday={weekday} />
      <p className="tnum text-sm text-fg-muted">
        <span className="text-base font-medium text-fg">{s.mastered} / {s.total}</span> Topics Mastered
        {s.skillGaps > 0 && <Badge tone="gap" className="ml-2">{s.skillGaps} Skill Gap{s.skillGaps > 1 ? 's' : ''}</Badge>}
      </p>
      {s.current ? (
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wide text-fg-subtle">Current Topic</p>
          <p className="text-sm font-medium">{s.current.title}</p>
          <Bar label="Breadth Check" topic={s.current.title} value={s.breadth} />
          <Bar label="Depth Check" topic={s.current.title} value={s.depth} />
        </div>
      ) : (
        <p className="text-sm text-fg-muted">{s.total === 0 ? 'No Topics yet.' : 'No Current Topic: everything unlocked is Mastered or waiting on a prerequisite.'}</p>
      )}
    </Panel>
  );
}

function WeeklyRhythm({ trackId, week, weekday }) {
  return (
    <ol aria-label="Weekly rhythm" className="flex gap-1.5">
      {DAYS.map((day, i) => {
        const on = week[i]?.includes(trackId);
        return (
          <li key={day} aria-label={`${day}${i === weekday ? ' (today)' : ''}: ${on ? 'scheduled' : 'not scheduled'}`} className="flex flex-col items-center gap-0.5">
            <span aria-hidden className={`h-3 w-3 rounded-full border ${on ? 'border-accent bg-accent' : 'border-line-strong'} ${i === weekday ? 'ring-2 ring-fg-subtle ring-offset-2 ring-offset-surface' : ''}`} />
            <span aria-hidden className="text-[10px] text-fg-subtle">{day[0]}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Bar({ label, topic, value }) {
  const { passed, total } = value;
  return (
    <div>
      <div className="tnum flex justify-between text-xs text-fg-muted"><span>{label}</span><span>{passed}/{total}</span></div>
      <div
        role="progressbar"
        aria-label={`${label}, ${topic}`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={passed}
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-raised"
      >
        <div className="h-full rounded-full bg-accent" style={{ width: total ? `${(passed / total) * 100}%` : '0%' }} />
      </div>
    </div>
  );
}

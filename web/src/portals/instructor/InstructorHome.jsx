import { memo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { addDays, fromNow, label, longDate, time, todayIST } from '../../format.js';
import Icon from '../../icons.jsx';
import { Alert, Badge, Card, Empty, ErrorBox, Spinner, useAsync } from '../../ui.jsx';
import { firstName, greeting, useNow } from '../shared.jsx';

// "Today" for an instructor: what is next, what still needs rating, the shift,
// sunrise and sunset, tomorrow's first lesson and any car that needs attention.
export default function InstructorHome() {
  const { user } = useAuth();
  if (!user.instructorId) {
    return (
      <div className="page ih">
        <header className="page-head">
          <div className="page-title">
            <h1>{greeting()}, {firstName(user.fullName)}</h1>
          </div>
        </header>
        <Alert tone="warn">Your sign-in is not linked to an instructor profile. Ask the owner to link it in Users &amp; Access.</Alert>
      </div>
    );
  }
  return <Today instructorId={user.instructorId} name={user.fullName} />;
}

// Lesson link into "After the lesson", with that day and lesson already open.
const rateLink = (l, day) => `/instructor?date=${day}&lesson=${l.id}`;

// Loads the day. Does not read the clock itself: only <DayPanel> does, so the
// minute tick leaves the header, Tomorrow and Vehicles cards alone.
// Answers are remembered (useAsync's key), so coming back here is instant.
function Today({ instructorId, name }) {
  const { hasPermission, hasAnyPermission } = useAuth();
  const today = todayIST();
  const tomorrow = addDays(today, 1);
  const canDay = hasPermission('progress:read');
  const canBoard = hasAnyPermission(['scheduling:manage', 'fleet:read']);
  const canFleet = hasPermission('fleet:read');

  const day = useAsync(
    (signal) => (canDay ? api.get('/progress/instructor-day', { instructorId, date: today }, { signal }) : Promise.resolve(null)),
    [canDay, instructorId, today],
    { key: canDay ? `instructor:day:${instructorId}:${today}` : null }
  );
  const nextDay = useAsync(
    (signal) => (canDay ? api.get('/progress/instructor-day', { instructorId, date: tomorrow }, { signal }) : Promise.resolve(null)),
    [canDay, instructorId, tomorrow],
    { key: canDay ? `instructor:day:${instructorId}:${tomorrow}` : null }
  );
  const board = useAsync(
    (signal) => (canBoard ? api.get('/timetable', { date: today }, { signal }) : Promise.resolve(null)),
    [canBoard, today],
    { key: canBoard ? `instructor:board:${today}` : null }
  );
  const fleet = useAsync(
    (signal) => (canFleet ? api.get('/fleet/vehicles', undefined, { signal }) : Promise.resolve(null)),
    [canFleet],
    { key: canFleet ? 'instructor:fleet' : null }
  );

  const me = board.data?.instructors.find((i) => i.id === instructorId);
  const shifts = (me?.shifts ?? []).filter(Boolean);
  const holds = (board.data?.blocks ?? []).filter((b) => b.kind === 'INSTRUCTOR' && b.ref_id === instructorId);
  const daylight = board.data?.daylight;

  return (
    <div className="page ih">
      <header className="page-head ih-head">
        <div className="page-title">
          <p className="ih-date">{longDate(today)}</p>
          <h1>{greeting()}, {firstName(name)}</h1>
          <p className="ih-facts">
            {board.data && (
              <span><Icon name="clock" size={16} /> {shifts.length ? `Shift ${shifts.join(', ')}` : 'No shift today'}</span>
            )}
            {daylight && <span><Icon name="sunrise" size={16} /> Sunrise {time(daylight.sunrise)}</span>}
            {daylight && <span><Icon name="sunset" size={16} /> Sunset {time(daylight.sunset)}</span>}
          </p>
        </div>
        <Link className="btn btn-primary btn-lg" to="/instructor"><Icon name="star" size={18} /> Rate a lesson</Link>
      </header>

      {holds.map((h) => (
        <Alert key={h.id} tone="warn">
          You are marked <strong>{label(h.reason).toLowerCase()}</strong> from {time(h.starts_at)} to {time(h.ends_at)}
          {h.note ? `: ${h.note}` : ''}. The school moved or cancelled your lessons in that time.
        </Alert>
      ))}

      {!canDay ? (
        <Alert tone="warn">Your role cannot open lesson lists. Ask the owner to grant progress:read in Users &amp; Access.</Alert>
      ) : (
        <DayPanel
          day={day}
          today={today}
          side={
            <>
              <TomorrowCard state={nextDay} tomorrow={tomorrow} />
              {canFleet && <VehicleCard state={fleet} />}
            </>
          }
        />
      )}
    </div>
  );
}

// Everything that depends on the time of day: the figures, "up next" and the agenda.
function DayPanel({ day, today, side }) {
  const now = useNow();
  const lessons = day.data ?? [];
  const current = lessons.find((l) => Date.parse(l.starts_at) <= now && Date.parse(l.ends_at) > now) ?? null;
  const focus = current ?? lessons.find((l) => Date.parse(l.starts_at) > now) ?? null;
  const toRate = lessons.filter((l) => !l.rated && Date.parse(l.starts_at) <= now);
  const done = lessons.filter((l) => l.status === 'DONE').length;
  const pickups = lessons.filter((l) => l.pickup).length;
  const ready = Boolean(day.data);

  return (
    <>
      <div className="smart-stats ih-stats">
        <StatTile icon="calendar" label="Lessons today" value={ready ? lessons.length : '…'} />
        <StatTile icon="checkCircle" label="Done" value={ready ? done : '…'} tone="ok" />
        <StatTile icon="star" label="Waiting for rating" value={ready ? toRate.length : '…'} tone={toRate.length ? 'warn' : undefined} />
        <StatTile icon="mapPin" label="Pick-ups" value={ready ? pickups : '…'} />
      </div>

      <div className="ih-grid">
        <div className="ih-col">
          <Card title={current ? 'Happening now' : 'Up next'} className="ih-next">
            {day.error ? (
              <ErrorBox error={day.error} />
            ) : !ready ? (
              <Spinner />
            ) : focus ? (
              <>
                <div className="ih-next-main">
                  <div className="ih-next-time">
                    <strong>{time(focus.starts_at)}</strong>
                    <span>to {time(focus.ends_at)}</span>
                  </div>
                  <div className="ih-next-text">
                    <h2>{focus.learner_name}</h2>
                    <p>{label(focus.kind)} lesson · {focus.vehicle_code}</p>
                    <div className="row">
                      <Badge tone={current ? 'success' : 'info'}>{current ? `Ends ${fromNow(focus.ends_at, now)}` : `Starts ${fromNow(focus.starts_at, now)}`}</Badge>
                      {focus.pickup && <Badge tone="warn">Home pick-up</Badge>}
                    </div>
                  </div>
                </div>
                <div className="row">
                  <Link className="btn btn-primary" to={rateLink(focus, today)}>
                    {current ? 'Rate this lesson' : 'Open focus & notes'}
                  </Link>
                </div>
              </>
            ) : (
              <div className="ih-done">
                <Icon name="checkCircle" size={28} />
                <div>
                  <strong>{lessons.length ? 'No more lessons today' : 'No lessons today'}</strong>
                  <p className="muted small">
                    {toRate.length ? `Rate the ${toRate.length} lesson${toRate.length === 1 ? '' : 's'} below before you finish.` : 'Everything is up to date.'}
                  </p>
                </div>
              </div>
            )}
          </Card>

          <Card title="Today's lessons" actions={<Link className="link-action" to="/timetable">Timetable <Icon name="arrowRight" size={16} /></Link>}>
            {day.error ? (
              <ErrorBox error={day.error} />
            ) : !ready ? (
              <Spinner />
            ) : lessons.length ? (
              <ol className="agenda">
                {lessons.map((l) => {
                  const started = Date.parse(l.starts_at) <= now;
                  const isNow = current?.id === l.id;
                  return (
                    <li key={l.id} className={`${isNow ? 'is-now' : ''} ${l.status === 'DONE' ? 'is-done' : ''}`.trim() || undefined}>
                      <span className="agenda-time">{time(l.starts_at)}</span>
                      <span className="agenda-dot" aria-hidden="true" />
                      <div className="agenda-body">
                        <strong>{l.learner_name}</strong>
                        <span className="muted small">
                          {label(l.kind)} · {l.vehicle_code} · until {time(l.ends_at)}
                          {l.pickup ? ' · pick-up' : ''}
                        </span>
                      </div>
                      <div className="agenda-action">
                        {l.rated ? (
                          <Badge tone="success">Rated</Badge>
                        ) : started ? (
                          <Link className="btn btn-primary btn-small" to={rateLink(l, today)}>Rate</Link>
                        ) : (
                          <Link className="btn btn-ghost btn-small" to={rateLink(l, today)}>Focus</Link>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <Empty>No lessons booked for you today.</Empty>
            )}
          </Card>
        </div>

        <div className="ih-col">{side}</div>
      </div>
    </>
  );
}

function StatTile({ icon, label: text, value, tone }) {
  return (
    <div className={`smart-stat${tone ? ` is-${tone}` : ''}`}>
      <Icon name={icon} size={22} />
      <div>
        <strong>{value}</strong>
        <span>{text}</span>
      </div>
    </div>
  );
}

const TomorrowCard = memo(function TomorrowCard({ state, tomorrow }) {
  return (
    <Card title="Tomorrow">
      {state.error ? (
        <ErrorBox error={state.error} />
      ) : !state.data ? (
        <Spinner />
      ) : state.data.length ? (
        <div className="stack">
          <p>
            <strong>{state.data.length}</strong> lesson{state.data.length === 1 ? '' : 's'}, first at{' '}
            <strong>{time(state.data[0].starts_at)}</strong> with {state.data[0].learner_name}.
          </p>
          <ul className="ih-mini">
            {state.data.slice(0, 5).map((l) => (
              <li key={l.id}>
                <span>{time(l.starts_at)}</span>
                <Link to={rateLink(l, tomorrow)}>{l.learner_name}</Link>
                <span className="muted small">{l.vehicle_code}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Empty>Nothing booked for tomorrow yet.</Empty>
      )}
    </Card>
  );
});

// Cars that are off the road, have papers running out, or have an open incident.
const VehicleCard = memo(function VehicleCard({ state }) {
  const items = [];
  for (const v of state.data ?? []) {
    if (v.blocked_reason) items.push({ id: `b-${v.id}`, tone: 'danger', text: `${v.code} is off the road: ${label(v.blocked_reason).toLowerCase()}` });
    else if (v.open_incidents > 0) items.push({ id: `i-${v.id}`, tone: 'warn', text: `${v.code} has an open incident` });
    for (const d of v.documents) {
      if (d.status === 'EXPIRED') items.push({ id: `d-${v.id}-${d.kind}`, tone: 'danger', text: `${v.code}: ${label(d.kind)} expired` });
    }
  }
  return (
    <Card title="Vehicles" actions={<Link className="link-action" to="/fleet">Daily checks <Icon name="arrowRight" size={16} /></Link>}>
      {state.error ? (
        <ErrorBox error={state.error} />
      ) : !state.data ? (
        <Spinner />
      ) : items.length ? (
        <ul className="ih-alerts">
          {items.slice(0, 6).map((i) => (
            <li key={i.id} className={`is-${i.tone}`}>
              <Icon name={i.tone === 'danger' ? 'alert' : 'info'} size={18} />
              {i.text}
            </li>
          ))}
        </ul>
      ) : (
        <div className="ih-done">
          <Icon name="checkCircle" size={24} />
          <div>
            <strong>All vehicles on the road</strong>
            <p className="muted small">Do the daily check before your first lesson.</p>
          </div>
        </div>
      )}
    </Card>
  );
});

import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { date, dateTime, label, longDate, rupees, time, todayIST } from '../../format.js';
import Icon from '../../icons.jsx';
import { Badge, Card, Empty, ErrorBox, Spinner, Stat, useAsync } from '../../ui.jsx';
import { Avatar, firstName, greeting, useNow } from '../shared.jsx';

// The console's start page: today's lessons, this month's numbers (owner),
// and everything that needs someone's attention, each linking to its page.
// A widget only asks the API for data the role may read, so the front desk
// gets the same page without the owner's figures and nothing is refused.
// Answers are remembered (useAsync's key), so coming back here from another
// page shows them at once while fresh ones load.
export default function ConsoleHome() {
  const { user, hasPermission, hasAnyPermission } = useAuth();
  const today = todayIST();
  const isOwner = user.role === 'OWNER';

  // Kept as one object per role, so the memoised widgets below are not
  // re-rendered each time another widget's data arrives.
  const can = useMemo(
    () => ({
      kpis: hasPermission('dashboard:view'),
      timetable: hasAnyPermission(['scheduling:manage', 'fleet:read']),
      enquiries: hasPermission('enrolment:write'),
      licence: hasPermission('licence:read'),
      fleet: hasPermission('fleet:read'),
      dues: hasPermission('billing:read'),
      messages: hasPermission('messages:manage'),
      fines: hasPermission('fines:manage'),
      book: hasPermission('scheduling:book'),
      search: hasPermission('enrolment:read'),
    }),
    [hasPermission, hasAnyPermission]
  );
  const kpis = useAllowed(can.kpis, 'home:kpis', (signal) => api.get('/dashboard', { period: 'month' }, { signal }));
  const board = useAllowed(can.timetable, `home:board:${today}`, (signal) => api.get('/timetable', { date: today }, { signal }), [today]);
  const enquiries = useAllowed(can.enquiries, 'home:enquiries', (signal) => api.get('/enquiries', { overdue: true }, { signal }));
  const licence = useAllowed(can.licence, 'home:licence', (signal) => api.get('/licence/board', undefined, { signal }));
  const fleet = useAllowed(can.fleet, 'home:fleet', (signal) => api.get('/fleet/vehicles', undefined, { signal }));
  const dues = useAllowed(can.dues, 'home:dues', (signal) => api.get('/dues', undefined, { signal }));
  const messages = useAllowed(can.messages, 'home:messages', (signal) => api.get('/messages', { status: 'QUEUED' }, { signal }));
  const fines = useAllowed(can.fines, 'home:fines', (signal) => api.get('/fines', undefined, { signal }));

  return (
    <div className="page ch">
      <header className="page-head ch-head">
        <div className="page-title">
          <p className="ch-date">{longDate(today)}</p>
          <h1>{greeting()}, {firstName(user.fullName)}</h1>
          <p className="muted">
            {isOwner ? 'How FirstGear is doing today, and what needs your attention.' : 'What the front desk needs to handle today.'}
          </p>
        </div>
        <div className="row page-actions">
          {can.enquiries && <Link className="btn btn-primary" to="/enquiries"><Icon name="plus" size={18} /> New enquiry</Link>}
          {can.book && <Link className="btn btn-secondary" to="/book"><Icon name="calendarPlus" size={18} /> Book a lesson</Link>}
          {can.search && <Link className="btn btn-secondary" to="/learners"><Icon name="search" size={18} /> Find a learner</Link>}
        </div>
      </header>

      {can.timetable && <TodayStrip state={board} />}
      {can.kpis && <MonthKpis state={kpis} />}

      <div className="ch-grid">
        <Attention licence={licence} enquiries={enquiries} fleet={fleet} messages={messages} fines={fines} can={can} />
        {can.timetable && <ComingUp state={board} />}
        {can.enquiries && <OverdueFollowUps state={enquiries} />}
        {can.dues && <TopDues state={dues} />}
      </div>
    </div>
  );
}

// useAsync that skips the request (data stays null) when the role may not read it.
function useAllowed(allowed, key, fn, deps = []) {
  return useAsync((signal) => (allowed ? fn(signal) : Promise.resolve(null)), [allowed, ...deps], { key: allowed ? key : null });
}

// Reads the clock itself, so the minute tick re-renders this strip only.
function TodayStrip({ state }) {
  const now = useNow();
  if (state.error) return <ErrorBox error={state.error} />;
  const b = state.data;
  const lessons = b?.lessons ?? [];
  const active = lessons.filter((l) => l.status !== 'NO_SHOW');
  // A lesson can be rated (and so marked done) once it has started.
  const stats = [
    { icon: 'calendar', label: 'Lessons today', value: active.length },
    { icon: 'clock', label: 'Still to come', value: lessons.filter((l) => l.status === 'BOOKED' && Date.parse(l.starts_at) > now).length },
    { icon: 'star', label: 'Awaiting rating', value: lessons.filter((l) => l.status === 'BOOKED' && Date.parse(l.starts_at) <= now).length },
    { icon: 'checkCircle', label: 'Done', value: lessons.filter((l) => l.status === 'DONE').length },
    { icon: 'mapPin', label: 'Pick-ups', value: active.filter((l) => l.pickup).length },
    { icon: 'alert', label: 'Sick / garage holds', value: b?.blocks.length ?? 0 },
  ];
  return (
    <section className="card ch-today" aria-label="Today">
      <div className="card-head">
        <h2>Today on the road</h2>
        {b?.daylight && (
          <span className="ch-daylight">
            <Icon name="sunrise" size={16} /> {time(b.daylight.sunrise)} · <Icon name="sunset" size={16} /> {time(b.daylight.sunset)}
          </span>
        )}
        <Link className="link-action" to="/timetable">Open timetable <Icon name="arrowRight" size={16} /></Link>
      </div>
      <div className="smart-stats">
        {stats.map((s) => (
          <div key={s.label} className="smart-stat">
            <Icon name={s.icon} size={20} />
            <div>
              <strong>{b ? s.value : '…'}</strong>
              <span>{s.label}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

const MonthKpis = memo(function MonthKpis({ state }) {
  return (
    <section className="ch-kpis" aria-label="This month">
      <div className="ch-section-head">
        <h2>This month</h2>
        <Link className="link-action" to="/dashboard">Business dashboard <Icon name="arrowRight" size={16} /></Link>
      </div>
      {state.error ? (
        <ErrorBox error={state.error} />
      ) : !state.data ? (
        <Spinner />
      ) : (
        <div className="grid grid-4">
          <Stat label="Collected" value={rupees(state.data.totals.collectedPaise)} hint="cash, card and UPI" tone="success" />
          <Stat label="Still owed (all time)" value={rupees(state.data.totals.duePaise)} hint={`${state.data.totals.learnersOwing} learners`} tone="danger" />
          <Stat
            label="First-try pass rate"
            value={state.data.totals.firstTryPassRate == null ? '—' : `${state.data.totals.firstTryPassRate}%`}
            hint={`${state.data.totals.firstTryTests} first attempts`}
          />
          <Stat
            label="Enquiry conversion"
            value={state.data.totals.conversionRate == null ? '—' : `${state.data.totals.conversionRate}%`}
            hint={`${state.data.totals.enrolled} of ${state.data.totals.enquiries} enquiries`}
          />
        </div>
      )}
    </section>
  );
});

const TONE_ORDER = { danger: 0, warn: 1, info: 2 };

// One list of things to act on, gathered from the modules the role can see.
const Attention = memo(function Attention({ licence, enquiries, fleet, messages, fines, can }) {
  const parts = [
    can.licence && licence,
    can.enquiries && enquiries,
    can.fleet && fleet,
    can.messages && messages,
    can.fines && fines,
  ].filter(Boolean);
  const items = [];

  for (const a of licence.data?.alerts ?? []) {
    items.push({
      id: `ll-${a.caseId}`,
      tone: 'danger',
      icon: 'idCard',
      text: `${a.learner}: learner's licence expires in ${a.daysToExpiry} days (${date(a.llValidTill)}), no driving test booked`,
      to: '/licence',
    });
  }
  const overdue = enquiries.data?.length ?? 0;
  if (overdue) {
    items.push({ id: 'enq', tone: 'warn', icon: 'phone', text: `${overdue} enquiry follow-up${overdue === 1 ? ' is' : 's are'} overdue`, to: '/enquiries' });
  }
  let papersDue = 0;
  let serviceDue = 0;
  for (const v of fleet.data ?? []) {
    if (v.blocked_reason) items.push({ id: `blk-${v.id}`, tone: 'danger', icon: 'car', text: `${v.code} is off the road: ${label(v.blocked_reason).toLowerCase()}`, to: '/fleet' });
    if (v.open_incidents > 0) items.push({ id: `inc-${v.id}`, tone: 'warn', icon: 'alert', text: `${v.code}: ${v.open_incidents} open incident${v.open_incidents === 1 ? '' : 's'}`, to: '/fleet' });
    for (const d of v.documents) {
      if (d.status === 'EXPIRED') items.push({ id: `doc-${v.id}-${d.kind}`, tone: 'danger', icon: 'idCard', text: `${v.code}: ${label(d.kind)} expired`, to: '/fleet' });
      else if (d.status === 'DUE_SOON') papersDue++;
    }
    if (v.serviceDue) serviceDue++;
  }
  if (papersDue) items.push({ id: 'papers', tone: 'warn', icon: 'idCard', text: `${papersDue} vehicle paper${papersDue === 1 ? '' : 's'} expire within 30 days`, to: '/fleet' });
  if (serviceDue) items.push({ id: 'service', tone: 'info', icon: 'car', text: `${serviceDue} vehicle${serviceDue === 1 ? ' is' : 's are'} due for service`, to: '/fleet' });
  const queued = messages.data?.length ?? 0;
  if (queued) items.push({ id: 'msg', tone: 'info', icon: 'message', text: `${queued} message${queued === 1 ? '' : 's'} waiting to be sent`, to: '/messages' });
  const unmatched = (fines.data ?? []).filter((f) => f.status === 'UNMATCHED').length;
  if (unmatched) items.push({ id: 'fines', tone: 'warn', icon: 'ticket', text: `${unmatched} traffic fine${unmatched === 1 ? '' : 's'} not matched to a driver`, to: '/fines' });

  const loading = parts.some((s) => s.loading && !s.data && !s.error);
  const errors = parts.filter((s) => s.error);
  items.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);

  return (
    <Card title="Needs attention" className="ch-attention" actions={items.length ? <Badge tone={items.some((i) => i.tone === 'danger') ? 'danger' : 'warn'}>{items.length}</Badge> : null}>
      {errors.map((s, i) => <ErrorBox key={i} error={s.error} />)}
      {items.length ? (
        <ul className="ch-alerts">
          {items.slice(0, 10).map((i) => (
            <li key={i.id} className={`is-${i.tone}`}>
              <Link to={i.to}>
                <span className="ch-alert-icon"><Icon name={i.icon} size={18} /></span>
                <span className="ch-alert-text">{i.text}</span>
                <Icon name="chevronRight" size={16} />
              </Link>
            </li>
          ))}
          {items.length > 10 && <li className="muted small ch-more">and {items.length - 10} more</li>}
        </ul>
      ) : loading ? (
        <Spinner />
      ) : !parts.length ? (
        <Empty>Nothing to show for your role.</Empty>
      ) : (
        <div className="ch-clear">
          <Icon name="checkCircle" size={28} />
          <div>
            <strong>All clear</strong>
            <p className="muted small">No expiring licences, overdue follow-ups, vehicle problems or unsent messages.</p>
          </div>
        </div>
      )}
    </Card>
  );
});

// Reads the clock itself: lessons drop off the list as they end.
function ComingUp({ state }) {
  const now = useNow();
  const b = state.data;
  const names = new Map((b?.instructors ?? []).map((i) => [i.id, i.name]));
  const next = (b?.lessons ?? [])
    .filter((l) => l.status === 'BOOKED' && Date.parse(l.ends_at) > now)
    .sort((x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at))
    .slice(0, 7);
  return (
    <Card title="Coming up today" actions={<Link className="link-action" to="/timetable">Timetable <Icon name="arrowRight" size={16} /></Link>}>
      {state.error ? (
        <ErrorBox error={state.error} />
      ) : !b ? (
        <Spinner />
      ) : next.length ? (
        <ul className="ch-list">
          {next.map((l) => {
            const started = Date.parse(l.starts_at) <= now;
            return (
              <li key={l.id}>
                <span className="ch-time">{time(l.starts_at)}</span>
                <div>
                  <strong>{l.learner_name}</strong>
                  <span className="muted small">
                    {names.get(l.instructor_id) ?? '—'} · {l.vehicle_code}{l.pickup ? ' · pick-up' : ''}
                  </span>
                </div>
                <Badge tone={started ? 'success' : 'neutral'}>{started ? 'On the road' : label(l.kind)}</Badge>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>No more lessons today.</Empty>
      )}
    </Card>
  );
}

const OverdueFollowUps = memo(function OverdueFollowUps({ state }) {
  return (
    <Card title="Overdue follow-ups" actions={<Link className="link-action" to="/enquiries">Enquiries <Icon name="arrowRight" size={16} /></Link>}>
      {state.error ? (
        <ErrorBox error={state.error} />
      ) : !state.data ? (
        <Spinner />
      ) : state.data.length ? (
        <ul className="ch-list">
          {state.data.slice(0, 6).map((e) => (
            <li key={e.id}>
              <Avatar name={e.full_name} />
              <div>
                <strong>{e.full_name}</strong>
                <span className="muted small">
                  {label(e.source)} · due {dateTime(e.next_followup_at)}
                </span>
              </div>
              <a className="btn btn-ghost btn-small" href={`tel:${e.phone}`}>
                <Icon name="phone" size={16} /> Call
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Every enquiry has been followed up on time.</Empty>
      )}
    </Card>
  );
});

const TopDues = memo(function TopDues({ state }) {
  const total = (state.data ?? []).reduce((s, d) => s + d.due_paise, 0);
  return (
    <Card title="Largest dues" actions={<Link className="link-action" to="/dues">All dues <Icon name="arrowRight" size={16} /></Link>}>
      {state.error ? (
        <ErrorBox error={state.error} />
      ) : !state.data ? (
        <Spinner />
      ) : state.data.length ? (
        <>
          <p className="ch-total">
            <strong>{rupees(total)}</strong> owed by {state.data.length} learner{state.data.length === 1 ? '' : 's'}
          </p>
          <ul className="ch-list">
            {state.data.slice(0, 5).map((d) => (
              <li key={d.learner_id}>
                <Avatar name={d.full_name} />
                <div>
                  <strong>{d.full_name}</strong>
                  <span className="muted small">since {date(d.oldest_invoice)}</span>
                </div>
                <strong className="ch-amount">{rupees(d.due_paise)}</strong>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Empty>Nobody owes anything.</Empty>
      )}
    </Card>
  );
});

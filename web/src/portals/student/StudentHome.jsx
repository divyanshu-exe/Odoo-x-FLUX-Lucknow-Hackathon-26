import { memo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { date, dateParts, dateTime, dayName, fromNow, label, rupees, time } from '../../format.js';
import Icon from '../../icons.jsx';
import { LicenceStages, Meter } from '../../modules/progress/ProgressView.jsx';
import { Alert, Badge, Card, Empty, ErrorBox, ProgressBar, ProgressRing, Spinner, useAsync } from '../../ui.jsx';
import { firstName, greeting, useNow } from '../shared.jsx';

// The learner's start page: next lesson, course countdown, skills, test
// readiness, licence dates and fees. Every number comes from the learner's
// own records (the API only returns this learner's data). Answers are
// remembered (useAsync's key), so coming back here is instant.
export default function StudentHome() {
  const { user } = useAuth();
  if (!user.learnerId) {
    return (
      <div className="page sh">
        <header className="page-head">
          <div className="page-title">
            <h1>{greeting()}, {firstName(user.fullName)}</h1>
          </div>
        </header>
        <Alert tone="warn">Your sign-in is not linked to a learner record yet. Please ask the front desk to link it.</Alert>
      </div>
    );
  }
  return <Dashboard learnerId={user.learnerId} name={user.fullName} />;
}

function Dashboard({ learnerId, name }) {
  const progress = useAsync((signal) => api.get(`/learners/${learnerId}/progress`, undefined, { signal }), [learnerId], { key: `student:progress:${learnerId}` });
  const lessons = useAsync((signal) => api.get(`/learners/${learnerId}/lessons`, undefined, { signal }), [learnerId], { key: `student:lessons:${learnerId}` });
  const account = useAsync((signal) => api.get(`/learners/${learnerId}/account`, undefined, { signal }), [learnerId], { key: `student:account:${learnerId}` });

  return (
    <div className="page sh">
      <header className="page-head sh-head">
        <div className="page-title">
          <p className="sh-kicker">{progress.data?.learner.course ?? 'Student portal'}</p>
          <h1>{greeting()}, {firstName(name)}</h1>
        </div>
        <div className="row page-actions">
          <Link className="btn btn-primary btn-lg" to="/book"><Icon name="calendarPlus" size={18} /> Book a lesson</Link>
          <Link className="btn btn-secondary btn-lg" to="/practice"><Icon name="quiz" size={18} /> Practice test</Link>
        </div>
      </header>

      <div className="sh-grid">
        <NextLesson state={lessons} />
        <CourseCard state={progress} />
        <SkillsCard state={progress} />
        <TestsCard state={progress} />
        <FeesCard state={account} />
        <Upcoming state={lessons} />
        <LatestNote state={progress} />
      </div>
    </div>
  );
}

// Booked lessons that have not ended yet, soonest first. Reads the clock, so
// only the two cards that use it re-render each minute.
function useUpcoming(state) {
  const now = useNow();
  const upcoming = (state.data?.lessons ?? [])
    .filter((l) => l.status === 'BOOKED' && Date.parse(l.ends_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  return { now, upcoming };
}

function DateChip({ iso }) {
  const p = dateParts(iso);
  return (
    <span className="date-chip" aria-hidden="true">
      <small>{p.month}</small>
      <strong>{p.day}</strong>
      <small>{p.weekday}</small>
    </span>
  );
}

function State({ state, children }) {
  if (state.error) return <ErrorBox error={state.error} />;
  if (state.loading && !state.data) return <Spinner />;
  return children(state.data);
}

function NextLesson({ state }) {
  const { now, upcoming } = useUpcoming(state);
  const next = upcoming[0] ?? null;
  return (
    <Card title="Next lesson" className="sh-next">
      <State state={state}>
        {() =>
          next ? (
            <>
              <div className="sh-next-main">
                <DateChip iso={next.starts_at} />
                <div className="sh-next-text">
                  <h2>
                    {dayName(next.starts_at)}, {time(next.starts_at)} – {time(next.ends_at)}
                  </h2>
                  <p>
                    {label(next.kind)} lesson with <strong>{next.instructor_name}</strong> · {next.vehicle_code}
                  </p>
                  <div className="row">
                    <Badge tone="info">
                      {Date.parse(next.starts_at) <= now ? 'Happening now' : `Starts ${fromNow(next.starts_at, now)}`}
                    </Badge>
                    {next.pickup && <Badge tone="success">Home pick-up</Badge>}
                  </div>
                </div>
              </div>
              <div className="sh-next-foot">
                <p className="muted small">
                  <Icon name="info" size={16} /> Cancel at least 3 hours before the start, or the lesson counts as used.
                </p>
                <Link className="btn btn-secondary" to="/book">Manage my lessons</Link>
              </div>
            </>
          ) : (
            <div className="sh-empty">
              <span className="sh-empty-icon"><Icon name="calendarPlus" size={24} /></span>
              <div>
                <h2>No lesson booked yet</h2>
                <p className="muted">Choose a day and see the times when an instructor and a car are both free.</p>
              </div>
              <Link className="btn btn-primary" to="/book">Find a time</Link>
            </div>
          )
        }
      </State>
    </Card>
  );
}

const CourseCard = memo(function CourseCard({ state }) {
  return (
    <Card title="My course">
      <State state={state}>
        {(p) => {
          const b = p.balance;
          if (!p.learner.course) return <Empty>No active course. Ask the front desk to enrol you.</Empty>;
          if (!b.included) {
            return (
              <div className="stack">
                <p className="sh-course-name">{p.learner.course}</p>
                <p className="muted small">This course is paid per lesson. Book as many lessons as you like.</p>
                <p><strong>{b.used}</strong> lesson{b.used === 1 ? '' : 's'} taken · <strong>{b.booked}</strong> booked</p>
              </div>
            );
          }
          return (
            <div className="sh-course">
              <ProgressRing value={b.used} extra={b.booked} max={b.included} label={`${b.used} of ${b.included} lessons used, ${b.booked} booked`}>
                <strong>{b.used}</strong>
                <small>of {b.included} used</small>
              </ProgressRing>
              <ul className="sh-legend">
                <li><i className="sw sw-used" /> <strong>{b.used}</strong> taken</li>
                <li><i className="sw sw-booked" /> <strong>{b.booked}</strong> booked</li>
                <li><i className="sw sw-left" /> <strong>{Math.max(0, b.leftToBook)}</strong> left to book</li>
              </ul>
              {b.leftToBook <= 0 && <Alert tone="warn">All course lessons are used or booked. Extra lessons are charged.</Alert>}
            </div>
          );
        }}
      </State>
    </Card>
  );
});

const SkillsCard = memo(function SkillsCard({ state }) {
  return (
    <Card title="Skill passport" actions={<Link className="link-action" to="/progress">All skills <Icon name="arrowRight" size={16} /></Link>}>
      <State state={state}>
        {(p) => {
          const started = p.skills.filter((s) => s.rating != null);
          const testReady = p.skills.filter((s) => s.rating >= 4).length;
          const points = p.skills.reduce((sum, s) => sum + (s.rating ?? 0), 0);
          const weakest = [...started].sort((a, b) => a.rating - b.rating).slice(0, 3);
          return (
            <div className="stack">
              <div className="sh-skill-stats">
                <div><strong>{started.length}</strong><span>of {p.skills.length} started</span></div>
                <div><strong>{testReady}</strong><span>test-ready</span></div>
              </div>
              <ProgressBar value={points} max={p.skills.length * 4} label="Overall skill level" />
              {weakest.length > 0 && (
                <div className="sh-skill-list">
                  {weakest.map((s) => (
                    <div key={s.id} className="skill-row">
                      <span>{s.name}</span>
                      <Meter rating={s.rating} />
                    </div>
                  ))}
                </div>
              )}
              {p.nextFocus.length > 0 && (
                <div>
                  <p className="sh-mini-title">Practise next</p>
                  <div className="row">
                    {p.nextFocus.map((f) => <Badge key={f.id ?? f.name} tone="info">{f.name}</Badge>)}
                  </div>
                </div>
              )}
            </div>
          );
        }}
      </State>
    </Card>
  );
});

const TestsCard = memo(function TestsCard({ state }) {
  return (
    <Card title="Licence & tests">
      <State state={state}>
        {(p) => {
          const { ll, dl } = p.readiness;
          const lic = p.licence;
          return (
            <div className="stack">
              {lic && (
                <div className="sh-licence">
                  <LicenceStages stage={lic.stage} />
                  {lic.stage === 'DL_FAILED' && <span className="small">Last driving test not passed. Book a retest with the front desk.</span>}
                  {lic.ll_valid_till && <span className="small">LL valid till <strong>{date(lic.ll_valid_till)}</strong></span>}
                  {lic.dl_eligible_on && <span className="small">Driving test from <strong>{date(lic.dl_eligible_on)}</strong></span>}
                  {lic.next_test_at && <span className="small">Test booked <strong>{dateTime(lic.next_test_at)}</strong></span>}
                </div>
              )}
              <div className={`sh-check ${ll.ready ? 'is-ok' : ''}`}>
                <Icon name={ll.ready ? 'checkCircle' : 'quiz'} size={20} />
                <div>
                  <strong>Learner's licence test</strong>
                  <p className="muted small">
                    {ll.ready
                      ? 'Ready: your last three practice scores were 12 or more.'
                      : `Last practice scores: ${ll.lastScores.length ? ll.lastScores.join(', ') : 'none yet'} (need 12+ three times).`}
                  </p>
                </div>
              </div>
              <div className={`sh-check ${dl.ready ? 'is-ok' : ''}`}>
                <Icon name={dl.ready ? 'checkCircle' : 'car'} size={20} />
                <div>
                  <strong>Driving test</strong>
                  <p className="muted small">
                    {dl.ready ? 'Every RTO test skill is at 3/4 or better.' : `Still below 3/4: ${dl.weak.join(', ') || '—'}.`}
                  </p>
                </div>
              </div>
              <Link className="btn btn-secondary" to="/practice"><Icon name="quiz" size={18} /> Take a practice test</Link>
            </div>
          );
        }}
      </State>
    </Card>
  );
});

const FeesCard = memo(function FeesCard({ state }) {
  return (
    <Card title="Fees" actions={<Link className="link-action" to="/fees">Details <Icon name="arrowRight" size={16} /></Link>}>
      <State state={state}>
        {(a) => {
          const nextInstalment = a.instalments.find((i) => !i.paid);
          if (a.totalDuePaise <= 0) {
            return (
              <div className="sh-fees is-clear">
                <Icon name="checkCircle" size={24} />
                <div>
                  <strong>All paid up</strong>
                  <p className="muted small">{a.invoices.length} invoice{a.invoices.length === 1 ? '' : 's'}, nothing due.</p>
                </div>
              </div>
            );
          }
          return (
            <div className="stack">
              <div className="sh-fees">
                <span className="sh-amount">{rupees(a.totalDuePaise)}</span>
                <span className="muted small">balance due</span>
              </div>
              {nextInstalment && (
                <p className="small">
                  Next instalment: <strong>{label(nextInstalment.due_event)}</strong> · {rupees(nextInstalment.amount_paise)}
                </p>
              )}
              <p className="muted small">Pay by UPI from any invoice, or by card or cash at the office.</p>
            </div>
          );
        }}
      </State>
    </Card>
  );
});

function Upcoming({ state }) {
  const { upcoming } = useUpcoming(state);
  return (
    <Card title="Coming up" className="sh-upcoming" actions={<Link className="link-action" to="/book">All lessons <Icon name="arrowRight" size={16} /></Link>}>
      <State state={state}>
        {() =>
          upcoming.length ? (
            <ul className="sh-lessons">
              {upcoming.slice(0, 4).map((l) => (
                <li key={l.id}>
                  <DateChip iso={l.starts_at} />
                  <div>
                    <strong>{time(l.starts_at)} – {time(l.ends_at)}</strong>
                    <span className="muted small">{label(l.kind)} · {l.instructor_name} · {l.vehicle_code}</span>
                  </div>
                  {l.pickup && <Badge tone="success">Pick-up</Badge>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Nothing booked yet.</Empty>
          )
        }
      </State>
    </Card>
  );
}

const LatestNote = memo(function LatestNote({ state }) {
  return (
    <Card title="From your instructor" className="sh-note">
      <State state={state}>
        {(p) => {
          const n = p.notes[0];
          return n ? (
            <figure className="sh-quote">
              <blockquote>{n.note}</blockquote>
              <figcaption>
                <strong>{n.instructor_name}</strong> · {dateTime(n.starts_at)}
              </figcaption>
            </figure>
          ) : (
            <Empty>Notes from your instructors appear here after your lessons.</Empty>
          );
        }}
      </State>
    </Card>
  );
});

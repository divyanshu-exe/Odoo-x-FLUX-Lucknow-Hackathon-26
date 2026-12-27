import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { addDays, date as fmtDate, dateTime, label, rupees, time, todayIST } from '../../format.js';
import Icon from '../../icons.jsx';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Loading, Page, Pagination, useAsync, useDebouncedValue, useSubmit } from '../../ui.jsx';
import './scheduling.css';

export default function BookLessonPage() {
  const { user, hasPermission } = useAuth();
  const isLearner = user.role === 'LEARNER';
  const canManage = hasPermission('scheduling:manage');
  const [q, setQ] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [learnerPage, setLearnerPage] = useState(1);
  const [lessonStatus, setLessonStatus] = useState('');
  const [lessonPage, setLessonPage] = useState(1);
  const query = useDebouncedValue(q);
  const [learner, setLearner] = useState(null);
  const [date, setDate] = useState(addDays(todayIST(), 1));
  const [pickup, setPickup] = useState(false);
  const [allowDark, setAllowDark] = useState(false);
  const [instructorId, setInstructorId] = useState('');
  const [weeks, setWeeks] = useState(1);
  const [slots, setSlots] = useState(null);
  const [notice, setNotice] = useState(null);
  const learners = useAsync(
    (signal) =>
      api.get(
        '/scheduling/learners',
        { q: query || undefined, vehicleKind: vehicleFilter || undefined, page: learnerPage, pageSize: 8 },
        { signal }
      ),
    [query, vehicleFilter, learnerPage]
  );
  useEffect(() => {
    const rows = learners.data?.items ?? learners.data ?? [];
    if (isLearner && rows.length && !learner) {
      const self = rows[0];
      setLearner(self);
      setInstructorId(self.preferred_instructor_id ? String(self.preferred_instructor_id) : '');
    }
  }, [isLearner, learners.data, learner]);
  const instructors = useAsync((signal) => api.get('/scheduling/instructors', undefined, { signal }), []);
  const lessons = useAsync(
    (signal) =>
      learner
        ? api.get(
            `/learners/${learner.id}/lessons`,
            { status: lessonStatus || undefined, page: lessonPage, pageSize: 8 },
            { signal }
          )
        : Promise.resolve(null),
    [learner?.id, lessonStatus, lessonPage]
  );
  const selectedInstructorId = instructorId ? Number(instructorId) : undefined;
  const find = useSubmit(async () =>
    setSlots(await api.get('/availability', { learnerId: learner.id, date, pickup, instructorId: selectedInstructorId }))
  );
  const savePreferred = useSubmit(async () => {
    const updated = await api.patch(`/scheduling/learners/${learner.id}/preferred-instructor`, {
      instructorId: selectedInstructorId ?? null,
    });
    setLearner((prev) => (prev ? { ...prev, preferred_instructor_id: updated.preferred_instructor_id } : prev));
    setNotice({ tone: 'success', text: selectedInstructorId ? 'Preferred instructor saved.' : 'Preferred instructor cleared.' });
    learners.reload();
  });
  const book = useSubmit(async (slot, confirmExtraCharge = false) => {
    const payload = {
      learnerId: learner.id,
      startsAt: slot.starts_at,
      pickup,
      allowDark,
      confirmExtraCharge,
      instructorId: selectedInstructorId,
    };
    try {
      if (weeks > 1) {
        const r = await api.post('/lessons/recurring', { ...payload, weeks });
        setNotice({
          tone: 'success',
          text: `Booked ${r.count} weekly lessons starting ${dateTime(r.lessons[0].starts_at)}. SMS confirmations queued.`,
        });
      } else {
        const r = await api.post('/lessons', payload);
        setNotice({ tone: 'success', text: `Booked ${label(r.kind)} lesson at ${time(r.lesson.starts_at)} with ${r.lesson.instructor_name} in ${r.lesson.vehicle_code}. SMS queued.` });
      }
      setSlots(null);
      lessons.reload();
      learners.reload();
    } catch (err) {
      // Extra lesson: show the price and ask before booking.
      if (err.details?.requiresConfirmation && window.confirm(`${err.message}\n\nBook it?`)) return book.submit(slot, true);
      throw err;
    }
  });

  async function cancel(lesson) {
    try {
      const r = await api.post(`/lessons/${lesson.id}/cancel`, { by: 'LEARNER' });
      setNotice({ tone: r.countsAgainstCourse ? 'warn' : 'success', text: r.message });
      lessons.reload();
      learners.reload();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }

  return (
    <Page
      title="Book a lesson"
      subtitle={
        isLearner
          ? 'Pick a day and see only the times when an instructor and a car are both free.'
          : 'Learners and staff see only times when an instructor and a vehicle are both free.'
      }
    >
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <div className={isLearner ? '' : 'grid grid-2'}>
        {!isLearner && (
          <Card title="1. Learner">
            <div className="filter-bar">
              <input
                type="search"
                placeholder="Search name or phone"
                aria-label="Search learner"
                value={q}
                onChange={(e) => { setQ(e.target.value); setLearnerPage(1); }}
              />
              <select
                value={vehicleFilter}
                aria-label="Filter by vehicle kind"
                onChange={(e) => { setVehicleFilter(e.target.value); setLearnerPage(1); }}
              >
                <option value="">All vehicles</option>
                <option value="CAR">Car</option>
                <option value="SCOOTER">Scooter</option>
              </select>
            </div>
            <Loading state={learners}>
              {(res) => {
                const list = res?.items ?? res ?? [];
                return list.length ? (
                  <div className="stack">
                    <div className="table-wrap">
                      <table>
                        <tbody>
                          {list.map((l) => (
                            <tr
                              key={l.id}
                              className={`is-clickable${learner?.id === l.id ? ' is-selected' : ''}`}
                              onClick={() => {
                                setLearner(l);
                                setInstructorId(l.preferred_instructor_id ? String(l.preferred_instructor_id) : '');
                                setLessonPage(1);
                                setSlots(null);
                              }}
                            >
                              <td>
                                {/* The row handles the click; the button lets keyboard users pick it too. */}
                                <button type="button" className="cell-button" aria-pressed={learner?.id === l.id}><strong>{l.full_name}</strong></button>
                                <br /><span className="muted small">{l.phone}</span>
                              </td>
                              <td>{l.course_name ?? <Badge>No course</Badge>}</td>
                              <td className="right">{l.lessons_included ? `${l.used}/${l.lessons_included} used` : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {res?.total != null && <Pagination {...res} onPage={setLearnerPage} />}
                  </div>
                ) : (
                  <Empty>No learners found.</Empty>
                );
              }}
            </Loading>
          </Card>
        )}

        <Card title={isLearner ? 'Book your lesson' : '2. Day and options'}>
          {!learner ? (
            <Empty>Pick a learner first.</Empty>
          ) : (
            <div className="stack">
              <p>
                <strong>{learner.full_name}</strong> · {learner.course_name}
                {learner.wants_woman_instructor && <Badge tone="info">Woman instructor</Badge>}
                {learner.lessons_included > 0 && (
                  <Badge tone={learner.left_to_book > 0 ? 'success' : 'warn'}>
                    {learner.left_to_book > 0 ? `${learner.left_to_book} course lessons left to book` : 'Course used up: extra lessons are charged'}
                  </Badge>
                )}
              </p>
              <div className="form-grid">
                <Field label="Date">
                  <input type="date" value={date} min={todayIST()} onChange={(e) => setDate(e.target.value)} />
                </Field>
                <Field label="Instructor">
                  <div className="row">
                    <select
                      value={instructorId}
                      onChange={(e) => {
                        setInstructorId(e.target.value);
                        setSlots(null);
                      }}
                    >
                      <option value="">Any available (usual first)</option>
                      {(instructors.data ?? [])
                        .filter((i) => !learner.vehicle_kind || i.vehicle_kinds.includes(learner.vehicle_kind))
                        .filter((i) => !learner.wants_woman_instructor || i.gender === 'F')
                        .map((i) => (
                          <option key={i.id} value={i.id}>{i.name}</option>
                        ))}
                    </select>
                    <Button
                      variant="ghost"
                      small
                      busy={savePreferred.busy}
                      disabled={String(learner.preferred_instructor_id ?? '') === instructorId}
                      onClick={() => savePreferred.submit()}
                    >
                      Save default
                    </Button>
                  </div>
                </Field>
                <Field label="Repeat weekly">
                  <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
                    <option value={1}>Single lesson</option>
                    {[2, 3, 4, 6, 8].map((w) => (
                      <option key={w} value={w}>{w} weeks</option>
                    ))}
                  </select>
                </Field>
                <label className="check"><input type="checkbox" checked={pickup} onChange={(e) => setPickup(e.target.checked)} /> Home pick-up</label>
                {canManage && (
                  <label className="check"><input type="checkbox" checked={allowDark} onChange={(e) => setAllowDark(e.target.checked)} /> Staff override: allow dark slots</label>
                )}
              </div>
              <ErrorBox error={find.error ?? savePreferred.error} />
              <Button busy={find.busy} onClick={() => find.submit()}>Find free slots</Button>
            </div>
          )}
        </Card>
      </div>

      {slots && (
        <Card
          title={`${isLearner ? '' : '3. '}Free ${slots.minutes}-minute slots on ${fmtDate(date)}`}
          actions={
            <span className="muted small">
              {label(slots.kind)} lesson{slots.pricePaise ? ` · ${rupees(slots.pricePaise)} + GST` : ''}
              {slots.travelMinutes ? ` · ${slots.travelMinutes} min pick-up travel reserved` : ''}
              {slots.daylight ? ` · sunrise ${time(slots.daylight.sunrise)}` : ''}
            </span>
          }
        >
          <ErrorBox error={book.error} />
          {slots.slots.length === 0 && <Empty>No free slot that day. Try another day.</Empty>}
          <div className="slots">
            {slots.slots.map((s) => (
              <button
                key={s.starts_at}
                type="button"
                className="slot"
                disabled={book.busy || (s.blocked && !allowDark)}
                title={s.blocked ?? ''}
                onClick={() => book.submit(s)}
              >
                <strong>
                  {time(s.starts_at)}
                  {s.dark && <Icon name="moon" size={15} className="icon-dark" title="Before sunrise or after sunset" />}
                </strong>
                <small>
                  {s.instructor_name}
                  {s.usualInstructor && <Icon name="star" size={13} className="icon-usual" title="Usual instructor" />}
                  {' · '}{s.vehicle_code}
                </small>
              </button>
            ))}
          </div>
          <p className="muted small slot-key">
            <span><Icon name="star" size={13} className="icon-usual" /> usual instructor</span>
            <span><Icon name="moon" size={13} /> before sunrise or after sunset (beginners are not booked then)</span>
          </p>
        </Card>
      )}

      {learner && (
        <Card
          title={isLearner ? 'My lessons' : 'Lessons of this learner'}
          actions={
            <select
              aria-label="Filter lessons by status"
              value={lessonStatus}
              onChange={(e) => { setLessonStatus(e.target.value); setLessonPage(1); }}
            >
              <option value="">All statuses</option>
              {['BOOKED', 'DONE', 'CANCELLED', 'LATE_CANCEL', 'NO_SHOW'].map((s) => (
                <option key={s} value={s}>{label(s)}</option>
              ))}
            </select>
          }
        >
          <Loading state={lessons}>
            {(d) =>
              d?.lessons?.length ? (
                <div className="stack">
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>When</th><th>Kind</th><th>With</th><th>Status</th><th /></tr></thead>
                      <tbody>
                        {d.lessons.map((l) => (
                          <tr key={l.id}>
                            <td>{dateTime(l.starts_at)}</td>
                            <td>{label(l.kind)}{l.price_paise ? ` · ${rupees(l.price_paise)}` : ''}</td>
                            <td>{l.instructor_name} · {l.vehicle_code}</td>
                            <td><Badge tone={l.status === 'BOOKED' ? 'info' : l.counts_against_course ? 'neutral' : 'warn'}>{label(l.status)}</Badge></td>
                            <td className="right">
                              {l.status === 'BOOKED' && new Date(l.starts_at) > new Date() && (
                                <Button variant="ghost" small onClick={() => cancel(l)}>{isLearner ? 'Cancel lesson' : 'Learner cancels'}</Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {d.pagination && <Pagination {...d.pagination} onPage={setLessonPage} />}
                </div>
              ) : (
                <Empty>No lessons match.</Empty>
              )
            }
          </Loading>
        </Card>
      )}
    </Page>
  );
}

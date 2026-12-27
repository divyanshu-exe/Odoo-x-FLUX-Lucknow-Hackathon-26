import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { label, time, todayIST } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Loading, Page, Pagination, useAsync, useSubmit } from '../../ui.jsx';
import './progress.css';

const RATING_HELP = { 1: 'Introduced', 2: 'Needs help', 3: 'Mostly on own', 4: 'Test-ready' };

// Instructor's phone screen: today's lessons, then rate what was practised (under a minute).
export default function RateLessonPage() {
  const { user } = useAuth();
  const isInstructor = user.role === 'INSTRUCTOR' && Boolean(user.instructorId);
  // An instructor rates their own lessons and never needs the list of instructors.
  const instructors = useAsync((signal) => (isInstructor ? Promise.resolve([]) : api.get('/scheduling/instructors', undefined, { signal })), [isInstructor]);
  const [instructorId, setInstructorId] = useState(() => (isInstructor ? user.instructorId : null));
  // ?date=YYYY-MM-DD&lesson=ID (links from the instructor's Today screen) open that day and lesson.
  const [params] = useSearchParams();
  const [date, setDate] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date') : todayIST()));
  const [lessonId, setLessonId] = useState(() => Number(params.get('lesson')) || null);
  const [lessonPage, setLessonPage] = useState(1);
  const day = useAsync(
    (signal) => (instructorId ? api.get('/progress/instructor-day', { instructorId, date }, { signal }) : Promise.resolve([])),
    [instructorId, date]
  );

  return (
    <Page title="After the lesson" subtitle="Instructor view: rate each skill practised, 1 to 4. Any instructor sees it next time.">
      <Card>
        <div className="row">
          {isInstructor ? (
            <strong>{user.fullName}</strong>
          ) : (
            <select value={instructorId ?? ''} onChange={(e) => { setInstructorId(Number(e.target.value) || null); setLessonId(null); setLessonPage(1); }}>
              <option value="">I am…</option>
              {(instructors.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          )}
          <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setLessonPage(1); }} />
        </div>
        <Loading state={day}>
          {(lessons) => {
            const pageSize = 10;
            const totalPages = Math.max(1, Math.ceil(lessons.length / pageSize));
            const safePage = Math.min(lessonPage, totalPages);
            const slice = lessons.slice((safePage - 1) * pageSize, safePage * pageSize);
            return slice.length ? (
              <div className="stack">
                <table>
                  <tbody>
                    {slice.map((l) => (
                      <tr key={l.id} onClick={() => setLessonId(l.id)} className={`is-clickable${lessonId === l.id ? ' is-selected' : ''}`}>
                        <td className="nowrap">{time(l.starts_at)}</td>
                        <td>
                          <button type="button" className="cell-button" aria-pressed={lessonId === l.id}><strong>{l.learner_name}</strong></button>
                          <br /><span className="muted small">{label(l.kind)} · {l.vehicle_code}</span>
                        </td>
                        <td className="right">{l.rated ? <Badge tone="success">Rated</Badge> : <Badge>{label(l.status)}</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {lessons.length > pageSize && (
                  <Pagination page={safePage} totalPages={totalPages} total={lessons.length} pageSize={pageSize} onPage={setLessonPage} />
                )}
              </div>
            ) : instructorId ? <Empty>No lessons that day.</Empty> : null;
          }}
        </Loading>
      </Card>
      {lessonId && <RatingSheet key={lessonId} lessonId={lessonId} onSaved={day.reload} />}
    </Page>
  );
}

function RatingSheet({ lessonId, onSaved }) {
  const sheet = useAsync((signal) => api.get(`/lessons/${lessonId}/rating-sheet`, undefined, { signal }), [lessonId]);
  const [ratings, setRatings] = useState({});
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (sheet.data) setRatings(Object.fromEntries(sheet.data.currentRatings.map((r) => [r.skill_id, r.rating])));
  }, [sheet.data]);
  const save = useSubmit(async () => {
    const list = Object.entries(ratings).map(([skillId, rating]) => ({ skillId: Number(skillId), rating }));
    await api.post(`/lessons/${lessonId}/ratings`, { ratings: list, note: note || undefined });
    setSaved(true);
    onSaved();
  });

  return (
    <Loading state={sheet}>
      {(s) => (
        <div className="grid grid-2">
          <Card title={`${s.lesson.learner_name}: what to work on`} className="rate-focus">
            <p>
              Lesson {s.progress.balance.used + (s.lesson.status === 'BOOKED' ? 1 : 0)} of {s.progress.balance.included || '—'} ·{' '}
              {s.progress.learner.course}
            </p>
            <p><strong>Focus today:</strong> {s.progress.nextFocus.map((f) => `${f.name}${f.rating ? ` (${f.rating}/4)` : ' (new)'}`).join(', ')}</p>
            {s.progress.notes.slice(0, 2).map((n, i) => (
              <Alert key={i} tone="info"><strong>{n.instructor_name}:</strong> {n.note}</Alert>
            ))}
          </Card>
          <Card title="Rate the skills you practised">
            {saved && <Alert tone="success">Saved. The lesson is marked done and the course count is updated.</Alert>}
            {s.progress.skills.map((k) => (
              <div key={k.id} className="skill-row">
                <div>
                  {k.name} {k.on_rto_test && <Badge tone="warn">RTO test</Badge>}
                  <div className="muted small">Last: {k.rating ? `${k.rating}/4 ${RATING_HELP[k.rating]}` : 'not started'}</div>
                </div>
                <div className="rating-buttons">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      title={RATING_HELP[n]}
                      aria-label={`${k.name}: ${n}, ${RATING_HELP[n]}`}
                      aria-pressed={ratings[k.id] === n}
                      className={ratings[k.id] === n ? 'on' : ''}
                      onClick={() => setRatings((r) => (r[k.id] === n ? Object.fromEntries(Object.entries(r).filter(([id]) => Number(id) !== k.id)) : { ...r, [k.id]: n }))}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <Field label="Note for the next instructor" error={save.fields.note}>
              <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Hill start: rolled back twice" />
            </Field>
            <ErrorBox error={save.error} />
            <div><Button busy={save.busy} onClick={() => save.submit()}>Save and finish lesson</Button></div>
          </Card>
        </div>
      )}
    </Loading>
  );
}

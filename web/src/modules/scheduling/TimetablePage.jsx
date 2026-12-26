import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { addDays, label, time, todayIST } from '../../format.js';
import { Alert, Badge, Button, Card, Loading, Page, useAsync } from '../../ui.jsx';
import { HOURS, place } from './timeline.js';

// The whiteboard, replaced: every instructor (or vehicle) across 6 AM - 8 PM.
export default function TimetablePage() {
  const { user, hasPermission } = useAuth();
  const canManage = hasPermission('scheduling:manage');
  const [date, setDate] = useState(todayIST());
  const [view, setView] = useState('instructors');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState(null);
  const board = useAsync(() => api.get('/timetable', { date }), [date]);

  async function markSick(instructor) {
    if (!window.confirm(`Mark ${instructor.name} sick for the rest of ${date}? Their lessons will be moved.`)) return;
    try {
      const r = await api.post(`/instructors/${instructor.id}/unavailable`, { date, reason: 'SICK' });
      setNotice({ tone: r.cancelled.length ? 'warn' : 'success', text: `${instructor.name} marked sick. ${r.moved.length} lesson(s) moved to other instructors, ${r.cancelled.length} cancelled by the school (not counted, learners told by SMS).` });
      board.reload();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }

  async function lessonAction(lesson, action) {
    try {
      const r = action === 'cancel'
        ? await api.post(`/lessons/${lesson.id}/cancel`, { by: 'SCHOOL' })
        : await api.post(`/lessons/${lesson.id}/no-show`);
      setNotice({ tone: 'success', text: r.message ?? 'Marked as no-show (counts as used).' });
      setSelected(null);
      board.reload();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }

  return (
    <Page
      title="Timetable"
      subtitle="Every instructor and vehicle from 6 AM to 8 PM. The database refuses any overlap."
      actions={
        <>
          <Button variant="ghost" onClick={() => setDate(addDays(date, -1))}>Prev day</Button>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Button variant="ghost" onClick={() => setDate(addDays(date, 1))}>Next day</Button>
          <select value={view} onChange={(e) => setView(e.target.value)}>
            <option value="instructors">By instructor</option>
            <option value="vehicles">By vehicle</option>
          </select>
        </>
      }
    >
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <Loading state={board}>
        {(b) => (
          <Card
            title={`${b.lessons.filter((l) => l.status === 'BOOKED').length} booked lessons`}
            actions={
              b.daylight ? (
                <span className="muted small">Sunrise {time(b.daylight.sunrise)} · Sunset {time(b.daylight.sunset)} (shaded = dark)</span>
              ) : (
                <span className="muted small">No sunrise data yet</span>
              )
            }
          >
            <div className="legend">
              {['PRACTICAL', 'EXTRA', 'TRIAL', 'REFRESHER', 'TEST_DAY'].map((k) => (
                <span key={k}><i className={`k-${k}`} />{label(k)}</span>
              ))}
              <span><i style={{ background: '#99f6e4' }} />Pick-up travel</span>
              <span><i style={{ background: '#fecaca' }} />Sick / garage / breakdown</span>
            </div>
            <div className="table-wrap">
              <div className="tt">
                <div className="tt-row">
                  <span />
                  <div className="tt-hours">
                    {HOURS.map((h) => (
                      <span key={h} style={{ left: `${((h - 6) / 14) * 100}%` }}>{h <= 12 ? `${h} AM` : `${h - 12} PM`}</span>
                    ))}
                  </div>
                </div>
                {(view === 'instructors' ? b.instructors : b.vehicles).map((r) => (
                  <Row
                    key={r.id}
                    resource={r}
                    view={view}
                    board={b}
                    onSelect={setSelected}
                    onSick={view === 'instructors' && date >= todayIST() && (canManage || user.instructorId === r.id) ? () => markSick(r) : null}
                  />
                ))}
              </div>
            </div>
          </Card>
        )}
      </Loading>
      {selected && (
        <Card title={`${selected.learner_name}: ${label(selected.kind)} lesson`} actions={<Button variant="ghost" onClick={() => setSelected(null)}>Close</Button>}>
          <p>
            {time(selected.starts_at)} – {time(selected.ends_at)} · {selected.vehicle_code} · <Badge>{label(selected.status)}</Badge>
            {selected.pickup && <Badge tone="info">Pick-up ({selected.travel_before_min} min travel)</Badge>}
          </p>
          {selected.status === 'BOOKED' && (
            <div className="row">
              {canManage && new Date(selected.starts_at) > new Date() && (
                <Button variant="danger" onClick={() => lessonAction(selected, 'cancel')}>Cancel (school side, not counted)</Button>
              )}
              {(canManage || user.instructorId === selected.instructor_id) && new Date(selected.starts_at) <= new Date() && (
                <Button variant="ghost" onClick={() => lessonAction(selected, 'no-show')}>Mark no-show</Button>
              )}
            </div>
          )}
        </Card>
      )}
    </Page>
  );
}

function Row({ resource, view, board, onSelect, onSick }) {
  const key = view === 'instructors' ? 'instructor_id' : 'vehicle_id';
  const kind = view === 'instructors' ? 'INSTRUCTOR' : 'VEHICLE';
  const lessons = board.lessons.filter((l) => l[key] === resource.id);
  const holds = board.blocks.filter((h) => h.kind === kind && h.ref_id === resource.id);
  const { dayStart, dayEnd, daylight } = board;
  return (
    <div className="tt-row">
      <div className="tt-name">
        <div>
          <strong>{view === 'instructors' ? resource.name : resource.code}</strong>
          <small>
            {view === 'instructors'
              ? `${resource.gender === 'F' ? 'Woman · ' : ''}${resource.vehicle_kinds.join(' + ').toLowerCase()} · ${resource.shifts.filter(Boolean).join(', ')}`
              : `${resource.reg_no} · ${resource.kind.toLowerCase()}`}
          </small>
        </div>
        {onSick && <Button variant="ghost" small onClick={onSick}>Sick</Button>}
      </div>
      <div className="tt-track">
        {daylight && (
          <>
            <div className="tt-dark" style={place(dayStart, daylight.sunrise, dayStart, dayEnd)} />
            <div className="tt-dark" style={place(daylight.sunset, dayEnd, dayStart, dayEnd)} />
          </>
        )}
        {holds.map((h) => (
          <div key={h.id} className="tt-hold" style={place(h.starts_at, h.ends_at, dayStart, dayEnd)} title={h.note ?? h.reason}>
            {label(h.reason)}
          </div>
        ))}
        {lessons.map((l) => (
          <span key={l.id}>
            {view === 'instructors' && l.travel_before_min > 0 && (
              <div className="tt-travel" style={place(new Date(new Date(l.starts_at).getTime() - l.travel_before_min * 60000), l.starts_at, dayStart, dayEnd)} />
            )}
            <button
              type="button"
              className={`tt-block k-${l.kind} s-${l.status}`}
              style={place(l.starts_at, l.ends_at, dayStart, dayEnd)}
              title={`${time(l.starts_at)} ${l.learner_name} (${l.vehicle_code}) ${label(l.status)}`}
              onClick={() => onSelect(l)}
            >
              {l.learner_name.split(' ')[0]} · {view === 'instructors' ? l.vehicle_code : time(l.starts_at)}
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

import { useCallback, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { HOUR, MINUTE, addDays, date as fmtDate, istMs, label, time, todayIST } from '../../format.js';
import Gantt from '../../gantt.jsx';
import Icon from '../../icons.jsx';
import { Alert, Badge, Button, Card, Loading, Page, Pagination, useAsync, useDebouncedValue } from '../../ui.jsx';
import './scheduling.css';

const KINDS = ['PRACTICAL', 'EXTRA', 'TRIAL', 'REFRESHER', 'TEST_DAY'];
// Zoom = minimum width in px of the 6 AM - 8 PM area (14 hours).
const ZOOMS = [
  { key: 'fit', label: 'Fit', px: 720 },
  { key: 'wide', label: '1.5×', px: 14 * 90 },
  { key: 'xwide', label: '2.5×', px: 14 * 150 },
];
const hourLabel = (h) => (h === 12 ? '12 PM' : h < 12 ? `${h} AM` : `${h - 12} PM`);
const firstName = (name) => (name ?? '').split(' ')[0];

// The whiteboard, replaced: a Gantt chart of every instructor (or vehicle)
// from 6 AM to 8 PM, with pick-up travel, sick days, garage visits, off-shift
// hours, darkness and a live "now" line.
export default function TimetablePage() {
  const { user, hasPermission } = useAuth();
  const canManage = hasPermission('scheduling:manage');
  // Staff mark any instructor sick; an instructor only themself.
  const ownInstructorId = canManage ? null : user.instructorId ?? -1;
  const [date, setDate] = useState(todayIST);
  const [view, setView] = useState('instructors');
  const [vehicleKind, setVehicleKind] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(q).trim();
  const [zoom, setZoom] = useState('fit');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState(null);
  const board = useAsync(
    (signal) =>
      api.get(
        '/timetable',
        { date, vehicleKind: vehicleKind || undefined, q: search || undefined, view, page, pageSize: 20 },
        { signal }
      ),
    [date, vehicleKind, search, view, page]
  );
  const { reload } = board;

  const goTo = (day) => {
    if (!day) return; // cleared date input
    setDate(day);
    setPage(1);
    setSelected(null);
  };

  const markSick = useCallback(async (instructor, day) => {
    if (!window.confirm(`Mark ${instructor.name} sick for the rest of ${day}? Their lessons will be moved.`)) return;
    try {
      const r = await api.post(`/instructors/${instructor.id}/unavailable`, { date: day, reason: 'SICK' });
      setNotice({ tone: r.cancelled.length ? 'warn' : 'success', text: `${instructor.name} marked sick. ${r.moved.length} lesson(s) moved to other instructors, ${r.cancelled.length} cancelled by the school (not counted, learners told by SMS).` });
      setSelected(null);
      reload();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }, [reload]);

  async function lessonAction(lesson, action) {
    try {
      const r = action === 'cancel'
        ? await api.post(`/lessons/${lesson.id}/cancel`, { by: 'SCHOOL' })
        : await api.post(`/lessons/${lesson.id}/no-show`);
      setNotice({ tone: 'success', text: r.message ?? 'Marked as no-show (counts as used).' });
      setSelected(null);
      reload();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }

  // Rebuilt only when the data or the view changes, never on selection or notices.
  const chart = useMemo(
    () => (board.data ? buildChart(board.data, view, markSick, ownInstructorId) : null),
    [board.data, view, markSick, ownInstructorId]
  );
  const onBarClick = useCallback((bar) => setSelected(bar.data), []);
  const trackPx = ZOOMS.find((z) => z.key === zoom).px;

  return (
    <Page
      title="Timetable"
      subtitle="Every instructor and vehicle from 6 AM to 8 PM. The database refuses any overlap."
      actions={
        <>
          <Button variant="ghost" onClick={() => goTo(todayIST())} disabled={date === todayIST()}>Today</Button>
          <span className="btn-group" role="group" aria-label="Day">
            <Button variant="ghost" onClick={() => goTo(addDays(date, -1))} aria-label="Previous day" title="Previous day">
              <Icon name="chevronLeft" size={18} />
            </Button>
            <Button variant="ghost" onClick={() => goTo(addDays(date, 1))} aria-label="Next day" title="Next day">
              <Icon name="chevronRight" size={18} />
            </Button>
          </span>
          <input type="date" value={date} onChange={(e) => goTo(e.target.value)} aria-label="Day" />
          <input
            type="search"
            placeholder={view === 'instructors' ? 'Filter instructor' : 'Filter vehicle'}
            aria-label="Filter timetable"
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            style={{ width: 160 }}
          />
          <select value={vehicleKind} onChange={(e) => { setVehicleKind(e.target.value); setPage(1); }} aria-label="Filter by vehicle kind">
            <option value="">All vehicles</option>
            <option value="CAR">Car</option>
            <option value="SCOOTER">Scooter</option>
          </select>
          <select value={view} onChange={(e) => { setView(e.target.value); setPage(1); }} aria-label="Rows">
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
            title={`${b.totalBooked ?? chart.stats.booked} booked lessons`}
            actions={
              <div className="row">
                <span className="muted small">
                  {chart.stats.done} done · {chart.stats.pickups} pick-ups
                  {b.daylight ? ` · sunrise ${time(b.daylight.sunrise)} · sunset ${time(b.daylight.sunset)}` : ' · no sunrise data yet'}
                </span>
                <span className="btn-group" role="group" aria-label="Zoom">
                  {ZOOMS.map((z) => (
                    <Button key={z.key} small variant={z.key === zoom ? 'primary' : 'ghost'} aria-pressed={z.key === zoom} onClick={() => setZoom(z.key)}>{z.label}</Button>
                  ))}
                </span>
              </div>
            }
          >
            <div className="legend">
              {KINDS.map((k) => <span key={k}><i className={`k-${k}`} />{label(k)}</span>)}
              <span><i className="tt-travel" />Pick-up travel</span>
              <span><i className="tt-hold" />Sick / garage / breakdown</span>
              <span><i className="tt-off" />Off shift</span>
              <span><i className="tt-night" />Dark</span>
              <span><i className="legend-now" />Now</span>
              <span><i className="legend-load" />Share of shift booked</span>
            </div>
            <div className={board.loading ? 'tt-stale' : undefined} aria-busy={board.loading}>
              <Gantt
                label={`Timetable for ${fmtDate(b.date)}, ${view === 'instructors' ? 'by instructor' : 'by vehicle'}`}
                from={chart.from}
                to={chart.to}
                ticks={chart.ticks}
                shades={chart.shades}
                rows={chart.rows}
                showNow={b.date === todayIST()}
                selectedId={selected?.id ?? null}
                onBarClick={onBarClick}
                labelWidth={220}
                minTrackWidth={trackPx}
                empty={<p className="gantt-empty muted">Nothing to show.</p>}
              />
            </div>
            {b.pagination && <Pagination {...b.pagination} onPage={setPage} />}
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

// Turns the /timetable payload into Gantt rows. Lessons and blocks are grouped
// by resource in one pass, instead of filtering every list once per row.
// ownInstructorId: null = may mark anyone sick, otherwise only that instructor.
function buildChart(b, view, onSick, ownInstructorId) {
  const from = Date.parse(b.dayStart);
  const to = Date.parse(b.dayEnd);
  const byInstructors = view === 'instructors';

  const ticks = [];
  for (let t = from; t <= to; t += 30 * MINUTE) {
    const major = (t - from) % HOUR === 0;
    ticks.push({ at: t, major, label: major ? hourLabel(6 + (t - from) / HOUR) : null });
  }
  const shades = b.daylight
    ? [
        { from, to: Date.parse(b.daylight.sunrise), className: 'tt-night' },
        { from: Date.parse(b.daylight.sunset), to, className: 'tt-night' },
      ]
    : [];

  const lessonsOf = groupBy(b.lessons, (l) => (byInstructors ? l.instructor_id : l.vehicle_id));
  const blocksOf = groupBy(b.blocks, (h) => `${h.kind}:${h.ref_id}`);
  const instructorName = new Map(b.instructors.map((i) => [i.id, i.name]));
  const vehicleCount = groupBy(b.vehicles, (v) => v.kind);
  const canMarkSick = b.date >= todayIST();

  const stats = { booked: 0, done: 0, pickups: 0 };
  for (const l of b.lessons) {
    if (l.status === 'BOOKED') stats.booked++;
    if (l.status === 'DONE') stats.done++;
    if (l.pickup) stats.pickups++;
  }

  const rows = [];
  let group = null;
  for (const r of byInstructors ? b.instructors : b.vehicles) {
    if (!byInstructors && r.kind !== group) {
      group = r.kind;
      rows.push({ id: `group-${r.kind}`, group: true, label: r.kind === 'CAR' ? 'Cars' : 'Scooters', sub: String(vehicleCount.get(r.kind).length) });
    }

    const bars = [];
    let busy = 0;
    for (const l of lessonsOf.get(r.id) ?? []) {
      const start = Date.parse(l.starts_at);
      const end = Date.parse(l.ends_at);
      const travel = l.travel_before_min * MINUTE;
      if (travel > 0) {
        bars.push({ id: `travel-${l.id}`, from: start - travel, to: start, className: 'tt-travel', passive: true, title: `Pick-up travel for ${l.learner_name}, ${l.travel_before_min} min` });
      }
      const other = byInstructors ? l.vehicle_code : firstName(instructorName.get(l.instructor_id));
      bars.push({
        id: l.id,
        from: start,
        to: end,
        className: `k-${l.kind} s-${l.status}`,
        text: other ? `${firstName(l.learner_name)} · ${other}` : firstName(l.learner_name),
        title: `${time(start)}–${time(end)} ${l.learner_name} · ${label(l.kind)} · ${byInstructors ? l.vehicle_code : instructorName.get(l.instructor_id) ?? ''} · ${label(l.status)}`,
        data: l,
      });
      busy += end - start + travel;
    }
    for (const h of blocksOf.get(`${byInstructors ? 'INSTRUCTOR' : 'VEHICLE'}:${r.id}`) ?? []) {
      const text = label(h.reason);
      bars.push({ id: `hold-${h.id}`, from: Date.parse(h.starts_at), to: Date.parse(h.ends_at), className: 'tt-hold', passive: true, text, title: h.note ? `${text}: ${h.note}` : text });
    }

    let capacity = to - from;
    let rowShades;
    let sub;
    let shiftText = null;
    if (byInstructors) {
      const shifts = r.shifts
        .filter(Boolean)
        .map((s) => s.split('-').map((hhmm) => istMs(b.date, hhmm)))
        .sort((x, y) => x[0] - y[0]);
      rowShades = gaps(shifts, from, to).map(([a, z]) => ({ from: a, to: z, className: 'tt-off', title: 'Off shift' }));
      capacity = shifts.reduce((s, [a, z]) => s + Math.max(0, Math.min(z, to) - Math.max(a, from)), 0);
      // Shift hours are drawn as the hatched off-shift area, so the label only needs them in its tooltip.
      shiftText = r.shifts.filter(Boolean).join(', ') || 'no shift';
      sub = `${r.gender === 'F' ? 'Woman · ' : ''}${r.vehicle_kinds.join(' + ').toLowerCase()}${shifts.length ? '' : ' · no shift'}`;
    } else {
      sub = r.reg_no;
    }
    const load = capacity > 0 ? busy / capacity : null;
    const count = lessonsOf.get(r.id)?.length ?? 0;
    const name = byInstructors ? r.name : r.code;
    const loadTitle = `${count} lesson${count === 1 ? '' : 's'}, ${hours(busy)} incl. pick-up travel${load == null ? '' : ` (${Math.round(load * 100)}% of ${byInstructors ? 'shift' : 'the day'})`}`;

    rows.push({
      id: `${view}-${r.id}`,
      label: name,
      sub,
      labelTitle: [name, sub, shiftText && `Shift ${shiftText}`, loadTitle].filter(Boolean).join('\n'),
      bars,
      shades: rowShades,
      load,
      loadTitle,
      aside: byInstructors && canMarkSick && (ownInstructorId == null || ownInstructorId === r.id)
        ? <Button variant="ghost" small onClick={() => onSick(r, b.date)}>Sick</Button>
        : null,
    });
  }
  return { from, to, ticks, shades, rows, stats };
}

function groupBy(list, keyOf) {
  const map = new Map();
  for (const item of list) {
    const key = keyOf(item);
    const bucket = map.get(key);
    if (bucket) bucket.push(item);
    else map.set(key, [item]);
  }
  return map;
}

// The parts of [from, to] not covered by the (sorted) intervals.
function gaps(intervals, from, to) {
  const out = [];
  let cursor = from;
  for (const [a, z] of intervals) {
    if (a > cursor) out.push([cursor, Math.min(a, to)]);
    cursor = Math.max(cursor, z);
  }
  if (cursor < to) out.push([cursor, to]);
  return out;
}

function hours(ms) {
  const m = Math.round(ms / MINUTE);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`;
}

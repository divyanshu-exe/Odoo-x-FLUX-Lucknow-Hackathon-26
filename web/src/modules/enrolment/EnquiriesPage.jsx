import { memo, useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { addDays, dateTime, istIso, label, todayIST } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Loading, Page, Pagination, useAsync, useDebouncedValue, useSubmit } from '../../ui.jsx';

const EMPTY = {
  fullName: '', phone: '', lang: 'en', source: 'CALL', vehicleWanted: 'CAR', hasLl: false, llNumber: '',
  preferredTime: 'MORNING', pickupNeeded: false, wantsWomanInstructor: false, notes: '',
};
const STAGE_TONE = { NEW: 'info', CONTACTED: 'neutral', TRIAL_BOOKED: 'info', TRIAL_DONE: 'success', ENROLLED: 'success', LOST: 'danger' };
const CLOSED = ['ENROLLED', 'LOST'];

const waLink = (phone, text) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;

// Trial start times, every 15 minutes from 6:00 to 19:15 (built once, not on every render).
const TRIAL_TIMES = Array.from({ length: (19 * 60 + 15 - 6 * 60) / 15 + 1 }, (_, i) => {
  const m = 6 * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
});

export default function EnquiriesPage() {
  const [filter, setFilter] = useState('open');
  const [source, setSource] = useState('');
  const [vehicleWanted, setVehicleWanted] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(q).trim();
  const [notice, setNotice] = useState(null);
  const [trialFor, setTrialFor] = useState(null);
  const list = useAsync(
    (signal) =>
      api.get(
        '/enquiries',
        {
          ...(filter === 'open' ? { stageGroup: 'OPEN' } : filter === 'closed' ? { stageGroup: 'CLOSED' } : filter === 'overdue' ? { overdue: true } : {}),
          source: source || undefined,
          vehicleWanted: vehicleWanted || undefined,
          q: search || undefined,
          page,
          pageSize: 15,
        },
        { signal }
      ),
    [filter, source, vehicleWanted, search, page]
  );
  const { reload } = list;

  const onCreated = useCallback((e) => {
    setNotice({ tone: 'success', text: `Enquiry E-${e.id} saved. Acknowledgement SMS queued. Follow up by ${dateTime(e.next_followup_at)}.` });
    setPage(1);
    reload();
  }, [reload]);

  const update = useCallback(async (e, patch, message) => {
    try {
      await api.patch(`/enquiries/${e.id}`, patch);
      setNotice({ tone: 'success', text: message });
      reload();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }, [reload]);

  return (
    <Page title="Enquiries" subtitle="Calls, missed calls, walk-ins and WhatsApp in one list. Nothing gets forgotten.">
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <NewEnquiryForm onCreated={onCreated} />

      <Card
        title="Follow-ups"
        actions={
          <div className="filter-bar">
            <input
              type="search"
              placeholder="Search name or phone"
              aria-label="Search enquiries"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
            <select value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }} aria-label="Filter by source">
              <option value="">All sources</option>
              {['CALL', 'MISSED_CALL', 'WALK_IN', 'WHATSAPP', 'WEB', 'REFERRAL'].map((s) => (
                <option key={s} value={s}>{label(s)}</option>
              ))}
            </select>
            <select value={vehicleWanted} onChange={(e) => { setVehicleWanted(e.target.value); setPage(1); }} aria-label="Filter by vehicle">
              <option value="">All vehicles</option>
              <option value="CAR">Car</option>
              <option value="SCOOTER">Scooter</option>
            </select>
            <select value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} aria-label="Show">
              <option value="open">Open</option>
              <option value="overdue">Overdue only</option>
              <option value="closed">Enrolled or lost</option>
              <option value="all">All</option>
            </select>
          </div>
        }
      >
        <Loading state={list}>
          {(res) => {
            const rows = res?.items ?? res ?? [];
            return rows.length ? (
              <div className="stack">
                <FollowUps rows={rows} onUpdate={update} onTrial={setTrialFor} />
                {res?.total != null && <Pagination {...res} onPage={setPage} />}
              </div>
            ) : (
              <Empty>Nothing here.</Empty>
            );
          }}
        </Loading>
      </Card>

      {trialFor && <TrialForm enquiry={trialFor} onClose={() => setTrialFor(null)} onDone={(text) => { setNotice({ tone: 'success', text }); setTrialFor(null); reload(); }} />}
    </Page>
  );
}

// Holds its own state, so typing an enquiry re-renders this form only, not
// the follow-up list below it.
function NewEnquiryForm({ onCreated }) {
  const [form, setForm] = useState(EMPTY);
  const set = (k) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [k]: value }));
  };
  const create = useSubmit(async () => {
    const body = { ...form, llNumber: form.hasLl ? form.llNumber : undefined, notes: form.notes || undefined };
    const e = await api.post('/enquiries', body);
    setForm(EMPTY);
    onCreated(e);
  });

  return (
    <Card title="New enquiry">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          create.submit();
        }}
      >
        <div className="form-grid">
          <Field label="Name" error={create.fields.fullName}><input value={form.fullName} onChange={set('fullName')} placeholder="e.g. Aditi Deshmukh" autoComplete="off" /></Field>
          <Field label="Mobile" error={create.fields.phone} hint="10 digits, +91 optional"><input value={form.phone} onChange={set('phone')} placeholder="e.g. 9822012345" inputMode="tel" autoComplete="off" /></Field>
          <Field label="Came via">
            <select value={form.source} onChange={set('source')}>
              {['CALL', 'MISSED_CALL', 'WALK_IN', 'WHATSAPP', 'WEB', 'REFERRAL'].map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </select>
          </Field>
          <Field label="Wants to learn" error={create.fields.vehicleWanted}>
            <select value={form.vehicleWanted} onChange={set('vehicleWanted')}>
              <option value="CAR">Car</option>
              <option value="SCOOTER">Scooter</option>
            </select>
          </Field>
          <Field label="Preferred time">
            <select value={form.preferredTime} onChange={set('preferredTime')}>
              {['MORNING', 'AFTERNOON', 'EVENING'].map((s) => <option key={s} value={s}>{label(s)}</option>)}
            </select>
          </Field>
          <Field label="SMS language">
            <select value={form.lang} onChange={set('lang')}>
              <option value="en">English</option>
              <option value="mr">मराठी</option>
              <option value="hi">हिंदी</option>
            </select>
          </Field>
        </div>
        <div className="checks">
          <label className="check"><input type="checkbox" checked={form.hasLl} onChange={set('hasLl')} /> Already has a learner's licence</label>
          <label className="check"><input type="checkbox" checked={form.pickupNeeded} onChange={set('pickupNeeded')} /> Needs home pick-up</label>
          <label className="check"><input type="checkbox" checked={form.wantsWomanInstructor} onChange={set('wantsWomanInstructor')} /> Asks for a woman instructor</label>
        </div>
        {form.hasLl && (
          <Field label="Learner's licence number" error={create.fields.llNumber}><input value={form.llNumber} onChange={set('llNumber')} placeholder="e.g. MH12 20260012345" /></Field>
        )}
        <Field label="Notes"><textarea rows={2} value={form.notes} onChange={set('notes')} placeholder="e.g. nervous, wants a trial lesson first" /></Field>
        <ErrorBox error={create.error} />
        <div><Button type="submit" busy={create.busy}>Save enquiry</Button></div>
      </form>
    </Card>
  );
}

// Re-rendered only when the list or the handlers change, not when a notice
// appears or the trial form opens.
const FollowUps = memo(function FollowUps({ rows, onUpdate, onTrial }) {
  const navigate = useNavigate();
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Person</th><th>Via</th><th>Wants</th><th>Stage</th><th>Follow up</th><th>Actions</th></tr></thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id} className={e.overdue ? 'highlight' : undefined}>
              <td>
                <strong>{e.full_name}</strong><br />
                <a href={`tel:${e.phone}`}>{e.phone}</a>
                {e.notes && <div className="muted small">{e.notes}</div>}
              </td>
              <td>{label(e.source)}</td>
              <td>
                {e.vehicle_wanted ? label(e.vehicle_wanted) : '—'}
                {e.wants_woman_instructor && <div><Badge tone="info">Woman instructor</Badge></div>}
              </td>
              <td>
                <Badge tone={e.overdue ? 'danger' : STAGE_TONE[e.stage]}>{e.overdue ? 'Overdue' : label(e.stage)}</Badge>
                {e.trial_at && <div className="muted small">Trial {dateTime(e.trial_at)}</div>}
                {e.lost_reason && <div className="muted small">{e.lost_reason}</div>}
              </td>
              <td className="small">{CLOSED.includes(e.stage) ? '—' : dateTime(e.next_followup_at)}</td>
              <td>
                {!CLOSED.includes(e.stage) && (
                  <div className="row">
                    {e.stage === 'NEW' && (
                      <Button small variant="ghost" onClick={() => onUpdate(e, { status: 'CONTACTED', nextFollowupAt: new Date(Date.now() + 86400000).toISOString() }, `${e.full_name} marked as contacted.`)}>
                        Called
                      </Button>
                    )}
                    {['NEW', 'CONTACTED'].includes(e.stage) && (
                      <Button small variant="secondary" onClick={() => onTrial(e)}>Book trial</Button>
                    )}
                    <Button small onClick={() => navigate(`/enrol/${e.id}`)}>Enrol</Button>
                    <a className="btn btn-ghost btn-small" target="_blank" rel="noreferrer" href={waLink(e.phone, `Hello ${e.full_name.split(' ')[0]}, this is FirstGear Driving School. When can we call you about lessons?`)}>WhatsApp</a>
                    <Button small variant="ghost" onClick={() => { const r = window.prompt('Why was this enquiry lost?'); if (r) onUpdate(e, { status: 'LOST', lostReason: r }, 'Marked as lost.'); }}>Lost</Button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});

function TrialForm({ enquiry, onClose, onDone }) {
  const [date, setDate] = useState(addDays(todayIST(), 1));
  const [timeOfDay, setTimeOfDay] = useState('17:00');
  const [pickup, setPickup] = useState(enquiry.pickup_needed);
  const book = useSubmit(async () => {
    const r = await api.post(`/enquiries/${enquiry.id}/trial`, { startsAt: istIso(date, timeOfDay), pickup });
    onDone(`Trial booked for ${enquiry.full_name}: ${dateTime(r.lesson.starts_at)} with ${r.lesson.instructor_name} in ${r.lesson.vehicle_code}.`);
  });
  return (
    <Card title={`Trial lesson for ${enquiry.full_name}`} actions={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <div className="form-grid">
        <Field label="Date"><input type="date" value={date} min={todayIST()} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Time">
          <select value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)}>{TRIAL_TIMES.map((t) => <option key={t}>{t}</option>)}</select>
        </Field>
        <label className="check"><input type="checkbox" checked={pickup} onChange={(e) => setPickup(e.target.checked)} /> Home pick-up</label>
      </div>
      <ErrorBox error={book.error} />
      <div><Button busy={book.busy} onClick={() => book.submit()}>Book trial</Button></div>
    </Card>
  );
}

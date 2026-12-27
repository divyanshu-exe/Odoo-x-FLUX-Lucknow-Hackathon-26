import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { date, dateTime, label, rupees, todayIST, addDays } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Loading, Page, Pagination, useAsync, useDebouncedValue, useSubmit } from '../../ui.jsx';

const DOC_TONE = { EXPIRED: 'danger', DUE_SOON: 'warn', OK: 'success' };

// Papers, services, fuel and breakdowns for every vehicle, with reminders before anything falls due.
export default function FleetPage() {
  const { hasPermission } = useAuth();
  const canManageFleet = hasPermission('fleet:manage');
  const [vehQ, setVehQ] = useState('');
  const [vehKind, setVehKind] = useState('');
  const [paperStatus, setPaperStatus] = useState('');
  const [vehPage, setVehPage] = useState(1);
  const [incStatus, setIncStatus] = useState('');
  const [incPage, setIncPage] = useState(1);
  const vehSearch = useDebouncedValue(vehQ).trim();
  const vehicles = useAsync(
    (signal) =>
      api.get(
        '/fleet/vehicles',
        { q: vehSearch || undefined, kind: vehKind || undefined, paperStatus: paperStatus || undefined, page: vehPage, pageSize: 10 },
        { signal }
      ),
    [vehSearch, vehKind, paperStatus, vehPage]
  );
  const incidents = useAsync(
    (signal) => api.get('/fleet/incidents', { status: incStatus || undefined, page: incPage, pageSize: 10 }, { signal }),
    [incStatus, incPage]
  );
  const [checking, setChecking] = useState(null);
  const [notice, setNotice] = useState(null);
  const reload = () => { vehicles.reload(); incidents.reload(); };

  const showMoves = (r) =>
    setNotice({
      tone: r.cancelled?.length ? 'warn' : 'success',
      text: r.incident
        ? `${r.vehicle}: incident logged, manager alerted. ${r.moved.length} lesson(s) moved to other vehicles${r.moved.length ? ` (${r.moved.map((m) => m.movedTo).join(', ')})` : ''}, ${r.cancelled.length} cancelled. Learners get an SMS.`
        : 'Daily check passed.',
    });

  async function breakdown(v) {
    const notes = window.prompt(`What happened to ${v.code}?`, "Won't start");
    if (notes === null) return;
    try {
      showMoves(await api.post(`/fleet/vehicles/${v.id}/incidents`, { kind: 'BREAKDOWN', notes, includeTomorrow: true }));
      reload();
    } catch (err) { setNotice({ tone: 'danger', text: err.message }); }
  }
  async function resolve(i) {
    const cost = window.prompt(`Repair cost for ${i.vehicle_code} (₹):`, '0');
    if (cost === null) return;
    try {
      await api.post(`/fleet/incidents/${i.id}/resolve`, { costPaise: Math.round(Number(cost) * 100) });
      setNotice({ tone: 'success', text: `${i.vehicle_code} is back in service.` });
      reload();
    } catch (err) { setNotice({ tone: 'danger', text: err.message }); }
  }
  async function renew(v, kind) {
    const till = window.prompt(`${label(kind)} for ${v.code} valid till (YYYY-MM-DD):`, addDays(todayIST(), 365));
    if (!till) return;
    try {
      await api.put(`/fleet/vehicles/${v.id}/documents/${kind}`, { validTill: till });
      setNotice({ tone: 'success', text: `${label(kind)} saved. An expired insurance or PUC blocks the vehicle automatically.` });
      reload();
    } catch (err) { setNotice({ tone: 'danger', text: err.message }); }
  }

  return (
    <Page title="Fleet" subtitle="12 dual-control cars and 6 scooters: papers, services, fuel and breakdowns in one place.">
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {checking && <DailyCheck vehicle={checking} onClose={() => setChecking(null)} onDone={(r) => { showMoves(r); setChecking(null); reload(); }} />}
      <Card
        title="Vehicles"
        actions={
          <div className="filter-bar">
            <input
              type="search"
              placeholder="Search code or reg no"
              aria-label="Search vehicles"
              value={vehQ}
              onChange={(e) => { setVehQ(e.target.value); setVehPage(1); }}
            />
            <select value={vehKind} onChange={(e) => { setVehKind(e.target.value); setVehPage(1); }} aria-label="Filter by vehicle type">
              <option value="">All types</option>
              <option value="CAR">Cars</option>
              <option value="SCOOTER">Scooters</option>
            </select>
            <select value={paperStatus} onChange={(e) => { setPaperStatus(e.target.value); setVehPage(1); }} aria-label="Filter by paper status">
              <option value="">All papers</option>
              <option value="EXPIRED">Expired papers</option>
              <option value="DUE_SOON">Due soon</option>
              <option value="OK">All OK</option>
            </select>
          </div>
        }
      >
        <Loading state={vehicles}>
          {(res) => {
            const list = res?.items ?? res ?? [];
            const avg = list.length ? list.reduce((s, v) => s + (v.breakdownsPer1000Km ?? 0), 0) / list.length : 0;
            return list.length ? (
              <div className="stack">
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Vehicle</th><th>Papers</th><th>km/l</th><th>Breakdowns / 1,000 km</th><th>Service</th><th>Today</th><th /></tr></thead>
                    <tbody>
                      {list.map((v) => (
                        <tr key={v.id} className={v.breakdownsPer1000Km > avg * 2 ? 'highlight' : ''}>
                          <td><strong>{v.code}</strong><br /><span className="muted small">{v.reg_no} · {v.odometer_km.toLocaleString('en-IN')} km</span></td>
                          <td>
                            {v.documents.map((d) => (
                              canManageFleet ? (
                                <button key={d.kind} type="button" className={`badge badge-${DOC_TONE[d.status]}`} onClick={() => renew(v, d.kind)} title={`Renew ${d.kind}`}>
                                  {d.kind} {d.status === 'OK' ? '' : d.daysLeft < 0 ? 'expired' : `${d.daysLeft}d`}
                                </button>
                              ) : (
                                <Badge key={d.kind} tone={DOC_TONE[d.status]}>
                                  {d.kind} {d.status === 'OK' ? '' : d.daysLeft < 0 ? 'expired' : `${d.daysLeft}d`}
                                </Badge>
                              )
                            ))}
                          </td>
                          <td>{v.km_per_litre ?? '—'}</td>
                          <td>{v.breakdownsPer1000Km ?? '—'} <span className="muted small">({v.incidents_90d} in 90 days)</span></td>
                          <td>{v.serviceDue ? <Badge tone="warn">Due soon</Badge> : <Badge tone="success">OK</Badge>}</td>
                          <td>
                            {v.blocked_reason && <Badge tone="danger">{label(v.blocked_reason)}</Badge>}
                            {v.last_check && <span className="small muted">check {v.last_check.passed ? 'OK' : 'failed'} {dateTime(v.last_check.at)}</span>}
                          </td>
                          <td className="right">
                            <div className="row">
                              <Button small variant="ghost" onClick={() => setChecking(v)}>Daily check</Button>
                              <Button small variant="danger" onClick={() => breakdown(v)}>Breakdown</Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {res?.total != null && <Pagination {...res} onPage={setVehPage} />}
              </div>
            ) : <Empty>No vehicles match.</Empty>;
          }}
        </Loading>
      </Card>
      <Card
        title="Incidents"
        actions={
          <select value={incStatus} onChange={(e) => { setIncStatus(e.target.value); setIncPage(1); }} aria-label="Filter incidents">
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        }
      >
        <Loading state={incidents}>
          {(res) => {
            const list = res?.items ?? res ?? [];
            return list.length ? (
              <div className="stack">
                <table>
                  <tbody>
                    {list.map((i) => (
                      <tr key={i.id}>
                        <td>{date(i.reported_at)}</td>
                        <td><strong>{i.vehicle_code}</strong> · {label(i.kind)}<div className="muted small">{i.notes}</div></td>
                        <td>{i.lessons_moved + i.lessons_cancelled > 0 && `${i.lessons_moved} moved, ${i.lessons_cancelled} cancelled`}</td>
                        <td>{i.status === 'OPEN' ? (canManageFleet ? <Button small onClick={() => resolve(i)}>Mark fixed</Button> : <Badge tone="warn">Open</Badge>) : <span className="small">{rupees(i.cost_paise)}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {res?.total != null && <Pagination {...res} onPage={setIncPage} />}
              </div>
            ) : <Empty>No incidents match.</Empty>;
          }}
        </Loading>
      </Card>
    </Page>
  );
}

function DailyCheck({ vehicle, onClose, onDone }) {
  const instructors = useAsync((signal) => api.get('/scheduling/instructors', undefined, { signal }), []);
  const [form, setForm] = useState({ instructorId: '', startsOk: true, dualBrakeOk: true, lightsOk: true, tyresOk: true, notes: '', includeTomorrow: true });
  const toggle = (k) => (e) => {
    const { checked } = e.target;
    setForm((f) => ({ ...f, [k]: checked }));
  };
  const save = useSubmit(async () => {
    onDone(await api.post(`/fleet/vehicles/${vehicle.id}/daily-check`, {
      ...form, instructorId: form.instructorId ? Number(form.instructorId) : undefined, notes: form.notes || undefined,
    }));
  });
  return (
    <Card title={`Daily check: ${vehicle.code}`} actions={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <select value={form.instructorId} aria-label="Checked by" onChange={(e) => { const instructorId = e.target.value; setForm((f) => ({ ...f, instructorId })); }}>
        <option value="">Checked by…</option>
        {(instructors.data ?? []).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
      <div className="row">
        <label className="check"><input type="checkbox" checked={form.startsOk} onChange={toggle('startsOk')} /> Starts</label>
        <label className="check"><input type="checkbox" checked={form.dualBrakeOk} onChange={toggle('dualBrakeOk')} /> Dual-control brake</label>
        <label className="check"><input type="checkbox" checked={form.lightsOk} onChange={toggle('lightsOk')} /> Lights and indicators</label>
        <label className="check"><input type="checkbox" checked={form.tyresOk} onChange={toggle('tyresOk')} /> Tyres</label>
      </div>
      <label className="check"><input type="checkbox" checked={form.includeTomorrow} onChange={toggle('includeTomorrow')} /> If it fails, also move tomorrow's lessons</label>
      <input placeholder="e.g. Brake light dim, tyre pressure low" aria-label="Notes" value={form.notes} onChange={(e) => { const notes = e.target.value; setForm((f) => ({ ...f, notes })); }} />
      <ErrorBox error={save.error} />
      <div><Button busy={save.busy} onClick={() => save.submit()}>Save check</Button></div>
    </Card>
  );
}

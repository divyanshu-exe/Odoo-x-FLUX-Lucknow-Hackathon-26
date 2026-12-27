import { useMemo, useState } from 'react';
import { label, rupees } from '../../format.js';
import { Card, Empty, Pagination, Stat } from '../../ui.jsx';

function Bars({ rows, valueKey, labelKey, format = (v) => v, tone, raw = false }) {
  const max = Math.max(1, ...rows.map((r) => r[valueKey]));
  return (
    <div className="bars">
      {rows.map((r) => (
        <div key={r[labelKey]} className="bar-row">
          <span>{raw ? r[labelKey] : label(r[labelKey])}</span>
          <div className="bar-track"><div className={`bar-fill ${tone ?? ''}`} style={{ width: `${(100 * r[valueKey]) / max}%` }} /></div>
          <span className="right">{format(r[valueKey])}</span>
        </div>
      ))}
    </div>
  );
}

const hourLabel = (h) => (h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);
const PAGE_SIZE = 10;

// Shared by the owner's dashboard and the read-only share link.
export default function DashboardView({ data }) {
  const [instQ, setInstQ] = useState('');
  const [instPage, setInstPage] = useState(1);
  const [vehQ, setVehQ] = useState('');
  const [vehKind, setVehKind] = useState('');
  const [vehPage, setVehPage] = useState(1);

  const t = data.totals;
  const worstCost = Math.max(0, ...data.vehicles.map((v) => v.cost_per_lesson_hour_paise ?? 0));

  const filteredInst = useMemo(() => {
    const q = instQ.trim().toLowerCase();
    return q ? data.instructorPay.filter((i) => i.name.toLowerCase().includes(q)) : data.instructorPay;
  }, [data.instructorPay, instQ]);
  const instTotalPages = Math.max(1, Math.ceil(filteredInst.length / PAGE_SIZE));
  const instSafePage = Math.min(instPage, instTotalPages);
  const instRows = filteredInst.slice((instSafePage - 1) * PAGE_SIZE, instSafePage * PAGE_SIZE);

  const filteredVeh = useMemo(() => {
    const q = vehQ.trim().toLowerCase();
    return data.vehicles.filter((v) => {
      if (vehKind && v.kind !== vehKind) return false;
      if (q && !v.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data.vehicles, vehQ, vehKind]);
  const vehTotalPages = Math.max(1, Math.ceil(filteredVeh.length / PAGE_SIZE));
  const vehSafePage = Math.min(vehPage, vehTotalPages);
  const vehRows = filteredVeh.slice((vehSafePage - 1) * PAGE_SIZE, vehSafePage * PAGE_SIZE);

  return (
    <div className="page">
      <div className="grid grid-4">
        <Stat label="Collected" value={rupees(t.collectedPaise)} hint="cash, card and UPI" tone="success" />
        <Stat label="Billed" value={rupees(t.billedPaise)} hint="incl. government fees" />
        <Stat label="Still owed (all time)" value={rupees(t.duePaise)} hint={`${t.learnersOwing} learners`} tone="danger" />
        <Stat label="First-try pass rate" value={t.firstTryPassRate == null ? '—' : `${t.firstTryPassRate}%`} hint={`${t.firstTryTests} first attempts`} />
        <Stat label="Enquiries that became learners" value={t.conversionRate == null ? '—' : `${t.conversionRate}%`} hint={`${t.enrolled} of ${t.enquiries} enquiries`} />
        <Stat label="Lessons done" value={t.done} hint={`${t.late_cancels} late cancels · ${t.no_shows} no-shows`} />
        <Stat label="Cancelled by school" value={t.school_cancels} hint="breakdowns and sick instructors" />
      </div>
      <div className="grid grid-2">
        <Card title="Income per course (school fees, incl. GST)">
          {data.incomePerCourse.length ? <Bars rows={data.incomePerCourse} labelKey="name" valueKey="paise" format={rupees} raw /> : <p className="empty">No invoices in this period.</p>}
        </Card>
        <Card title="Billed by stream">
          <Bars rows={data.billedByStream} labelKey="kind" valueKey="paise" format={rupees} />
        </Card>
        <Card title="Collected by mode">
          <Bars rows={data.collections} labelKey="mode" valueKey="paise" format={rupees} />
        </Card>
        <Card title="Enquiries by source (enrolled / enquiries)">
          <Bars rows={data.enquiriesBySource} labelKey="source" valueKey="enquiries" format={(v) => v} />
          <p className="small muted">{data.enquiriesBySource.map((s) => `${label(s.source)}: ${s.enrolled}/${s.enquiries}`).join(' · ')}</p>
        </Card>
        <Card title="Demand by hour (the 7 AM squeeze)">
          <Bars rows={data.demandByHour.map((d) => ({ ...d, hourName: hourLabel(d.hour) }))} labelKey="hourName" valueKey="lessons" tone="warn" raw />
        </Card>
        <Card
          title="Instructor pay (hours taught)"
          actions={
            <input
              type="search"
              placeholder="Filter instructor"
              aria-label="Filter instructor pay"
              value={instQ}
              onChange={(e) => { setInstQ(e.target.value); setInstPage(1); }}
              style={{ width: 170 }}
            />
          }
        >
          {instRows.length ? (
            <div className="stack">
              <table>
                <tbody>
                  {instRows.map((i) => (
                    <tr key={i.id}><td>{i.name}</td><td className="right">{(i.minutes / 60).toFixed(1)} h</td><td className="right">{rupees(i.pay_paise)}</td></tr>
                  ))}
                </tbody>
              </table>
              <Pagination page={instSafePage} totalPages={instTotalPages} total={filteredInst.length} pageSize={PAGE_SIZE} onPage={setInstPage} />
            </div>
          ) : (
            <Empty>No matching instructors.</Empty>
          )}
        </Card>
      </div>
      <Card
        title="What each vehicle costs to run"
        actions={
          <div className="filter-bar">
            <input
              type="search"
              placeholder="Filter vehicle"
              aria-label="Filter vehicle costs"
              value={vehQ}
              onChange={(e) => { setVehQ(e.target.value); setVehPage(1); }}
            />
            <select value={vehKind} onChange={(e) => { setVehKind(e.target.value); setVehPage(1); }} aria-label="Filter by vehicle type">
              <option value="">All types</option>
              <option value="CAR">Cars</option>
              <option value="SCOOTER">Scooters</option>
            </select>
          </div>
        }
      >
        {vehRows.length ? (
          <div className="stack">
            <div className="table-wrap">
              <table>
                <thead><tr><th>Vehicle</th><th className="right">Fuel</th><th className="right">Service</th><th className="right">Repairs</th><th className="right">Breakdowns</th><th className="right">Lesson hours</th><th className="right">Cost per lesson-hour</th></tr></thead>
                <tbody>
                  {vehRows.map((v) => (
                    <tr key={v.id} className={v.cost_per_lesson_hour_paise === worstCost && worstCost > 0 ? 'highlight' : ''}>
                      <td>{v.code}</td>
                      <td className="right">{rupees(v.fuel_paise)}</td>
                      <td className="right">{rupees(v.service_paise)}</td>
                      <td className="right">{rupees(v.repair_paise)}</td>
                      <td className="right">{v.breakdowns}</td>
                      <td className="right">{v.lesson_hours.toFixed(1)}</td>
                      <td className="right">{v.cost_per_lesson_hour_paise == null ? '—' : rupees(v.cost_per_lesson_hour_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={vehSafePage} totalPages={vehTotalPages} total={filteredVeh.length} pageSize={PAGE_SIZE} onPage={setVehPage} />
          </div>
        ) : (
          <Empty>No matching vehicles.</Empty>
        )}
      </Card>
    </div>
  );
}

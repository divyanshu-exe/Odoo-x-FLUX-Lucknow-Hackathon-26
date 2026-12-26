import { label, rupees } from '../../format.js';
import { Card, Stat } from '../../ui.jsx';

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

// Shared by the owner's dashboard and the read-only share link.
export default function DashboardView({ data }) {
  const t = data.totals;
  const worstCost = Math.max(...data.vehicles.map((v) => v.cost_per_lesson_hour_paise ?? 0));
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
        <Card title="Instructor pay (hours taught)">
          <table>
            <tbody>
              {data.instructorPay.map((i) => (
                <tr key={i.id}><td>{i.name}</td><td className="right">{(i.minutes / 60).toFixed(1)} h</td><td className="right">{rupees(i.pay_paise)}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
      <Card title="What each vehicle costs to run">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Vehicle</th><th className="right">Fuel</th><th className="right">Service</th><th className="right">Repairs</th><th className="right">Breakdowns</th><th className="right">Lesson hours</th><th className="right">Cost per lesson-hour</th></tr></thead>
            <tbody>
              {data.vehicles.map((v) => (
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
      </Card>
    </div>
  );
}

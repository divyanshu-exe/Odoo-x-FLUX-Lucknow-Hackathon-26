import { useState } from 'react';
import { api } from '../../api.js';
import { Alert, Button, Loading, Page, useAsync } from '../../ui.jsx';
import DashboardView from './DashboardView.jsx';

function toCsv(data) {
  const rows = [
    ['Section', 'Name', 'Value (₹)'],
    ...data.incomePerCourse.map((c) => ['Income per course', c.name, (c.paise / 100).toFixed(2)]),
    ...data.collections.map((c) => ['Collected', c.mode, (c.paise / 100).toFixed(2)]),
    ...data.vehicles.map((v) => ['Vehicle running cost', v.code, (v.cost_paise / 100).toFixed(2)]),
    ...data.instructorPay.map((i) => ['Instructor pay', i.name, (i.pay_paise / 100).toFixed(2)]),
  ];
  return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
}

export default function DashboardPage() {
  const [period, setPeriod] = useState('month');
  const [share, setShare] = useState(null);
  const data = useAsync(() => api.get('/dashboard', { period }), [period]);

  async function createShare() {
    const r = await api.post('/dashboard/share', { period });
    setShare(`${window.location.origin}${r.path}`);
  }
  function download() {
    const blob = new Blob([toCsv(data.data)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `firstgear-${period}.csv`;
    a.click();
  }

  return (
    <Page
      title="Owner dashboard"
      subtitle="How much did we earn, from where, and who still owes us?"
      actions={
        <div className="row no-print">
          {['today', 'week', 'month'].map((p) => (
            <Button key={p} variant={p === period ? 'primary' : 'ghost'} onClick={() => setPeriod(p)}>
              {p === 'today' ? 'Today' : p === 'week' ? 'This week' : 'This month'}
            </Button>
          ))}
          <Button variant="secondary" onClick={createShare}>Share link</Button>
          <Button variant="ghost" onClick={download} disabled={!data.data}>CSV</Button>
          <Button variant="ghost" onClick={() => window.print()}>Print / PDF</Button>
        </div>
      }
    >
      {share && <Alert tone="success">Read-only link, valid 24 hours: <a href={share} target="_blank" rel="noreferrer">{share}</a></Alert>}
      <Loading state={data}>{(d) => <DashboardView data={d} />}</Loading>
    </Page>
  );
}

import { useState } from 'react';
import { api } from '../../api.js';
import { Alert, Button, Loading, Page, useAsync } from '../../ui.jsx';
import DashboardView from './DashboardView.jsx';

// Excel and Sheets run a cell that starts with = + - or @ as a formula, so a
// name typed into the app could run one on the owner's computer. A leading
// apostrophe keeps such a name plain text.
const asText = (value) => (/^[=+\-@\t\r]/.test(String(value)) ? `'${value}` : value);

function toCsv(data) {
  const rows = [
    ['Section', 'Name', 'Value (₹)'],
    ...data.incomePerCourse.map((c) => ['Income per course', asText(c.name), (c.paise / 100).toFixed(2)]),
    ...data.collections.map((c) => ['Collected', asText(c.mode), (c.paise / 100).toFixed(2)]),
    ...data.vehicles.map((v) => ['Vehicle running cost', asText(v.code), (v.cost_paise / 100).toFixed(2)]),
    ...data.instructorPay.map((i) => ['Instructor pay', asText(i.name), (i.pay_paise / 100).toFixed(2)]),
  ];
  return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
}

export default function DashboardPage() {
  const [period, setPeriod] = useState('month');
  const [share, setShare] = useState(null);
  const data = useAsync((signal) => api.get('/dashboard', { period }, { signal }), [period]);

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
    // Free the file's memory once the browser has started the download.
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <Page
      title="Owner dashboard"
      subtitle="How much did we earn, from where, and who still owes us?"
      actions={
        <div className="row no-print">
          <span className="btn-group" role="group" aria-label="Period">
            {['today', 'week', 'month'].map((p) => (
              <Button key={p} variant={p === period ? 'primary' : 'ghost'} aria-pressed={p === period} onClick={() => setPeriod(p)}>
                {p === 'today' ? 'Today' : p === 'week' ? 'This week' : 'This month'}
              </Button>
            ))}
          </span>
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

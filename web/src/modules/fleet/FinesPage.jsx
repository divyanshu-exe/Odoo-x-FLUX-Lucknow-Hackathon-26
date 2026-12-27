import { useState } from 'react';
import { api } from '../../api.js';
import { dateTime, label, rupees } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Loading, Page, Pagination, useAsync, useDebouncedValue, useSubmit } from '../../ui.jsx';

// "Nobody knows who was driving it": paste the e-challan SMS, we find the lesson or trip.
export default function FinesPage() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(q).trim();
  const fines = useAsync(
    (signal) => api.get('/fines', { status: status || undefined, q: search || undefined, page, pageSize: 15 }, { signal }),
    [status, search, page]
  );
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const read = useSubmit(async () => {
    setResult(await api.post('/fines/parse-sms', { text }));
    setPage(1);
    fines.reload();
  });

  return (
    <Page title="Traffic fines" subtitle="Every fine traced to whoever had the car: a lesson (instructor + learner) or a logged trip.">
      <Card title="New challan SMS">
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the e-challan SMS here" />
        <p className="muted small">Official Pune messages come from CP-MAHPOL-S, but fraudsters copy that name. We only read the text and never open links.</p>
        <ErrorBox error={read.error} />
        <div className="row">
          <Button busy={read.busy} disabled={text.length < 20} onClick={() => read.submit()}>Read SMS and find the driver</Button>
          <Button variant="ghost" onClick={async () => setText((await api.get('/fines/sample-sms')).text)}>Load a sample SMS</Button>
        </div>
        {result && (
          <Alert tone={result.match.type === 'NONE' ? 'danger' : 'success'}>
            {rupees(result.fine.amount_paise)} for {result.fine.offence ?? 'an offence'} by {result.vehicle} at {dateTime(result.fine.offence_at)}.{' '}
            {result.match.type === 'LESSON' && <>It was a lesson: <strong>{result.match.instructor}</strong> was teaching <strong>{result.match.learner}</strong>.</>}
            {result.match.type === 'TRIP' && <>The car was out ({label(result.match.purpose)}) with <strong>{result.match.driver}</strong>.</>}
            {result.match.type === 'NONE' && result.match.message}
          </Alert>
        )}
      </Card>
      <Card
        title="All fines"
        actions={
          <div className="filter-bar">
            <input
              type="search"
              placeholder="Search challan, vehicle, driver"
              aria-label="Search fines"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter fines by status">
              <option value="">All statuses</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="UNMATCHED">Unmatched</option>
              <option value="PAID">Paid</option>
            </select>
          </div>
        }
      >
        <Loading state={fines}>
          {(res) => {
            const list = res?.items ?? res ?? [];
            return list.length ? (
              <div className="stack">
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>When</th><th>Vehicle</th><th>Offence</th><th>Driver</th><th className="right">Amount</th><th>Status</th></tr></thead>
                    <tbody>
                      {list.map((f) => (
                        <tr key={f.id} className={f.status === 'UNMATCHED' ? 'highlight' : ''}>
                          <td>{dateTime(f.offence_at)}</td>
                          <td>{f.vehicle_code}</td>
                          <td>{f.offence ?? '—'}<div className="muted small">{f.challan_no}</div></td>
                          <td>{f.responsible_name ?? '—'}{f.learner_name && <div className="muted small">learner: {f.learner_name}</div>}</td>
                          <td className="right">{rupees(f.amount_paise)}</td>
                          <td><Badge tone={f.status === 'UNMATCHED' ? 'danger' : 'success'}>{label(f.status)}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {res?.total != null && <Pagination {...res} onPage={setPage} />}
              </div>
            ) : (
              <Empty>No fines match.</Empty>
            );
          }}
        </Loading>
      </Card>
    </Page>
  );
}

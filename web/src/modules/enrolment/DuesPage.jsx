import { useState } from 'react';
import { api } from '../../api.js';
import { date, rupees } from '../../format.js';
import { Card, Empty, Loading, Page, Pagination, useAsync, useDebouncedValue } from '../../ui.jsx';

// Who still owes us? Many pay half on joining and the rest before the test.
export default function DuesPage() {
  const [q, setQ] = useState('');
  const [minDueRupees, setMinDueRupees] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(q).trim();
  const dues = useAsync(
    (signal) =>
      api.get(
        '/dues',
        { q: search || undefined, minDueRupees: minDueRupees ? Number(minDueRupees) : undefined, page, pageSize: 15 },
        { signal }
      ),
    [search, minDueRupees, page]
  );

  return (
    <Page
      title="Dues"
      subtitle="Learners with money still to pay, largest first."
      actions={
        <div className="filter-bar">
          <input
            type="search"
            placeholder="Search name or phone"
            aria-label="Search dues"
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
          />
          <input
            type="number"
            min="0"
            placeholder="Min due (₹)"
            aria-label="Minimum due in rupees"
            value={minDueRupees}
            onChange={(e) => { setMinDueRupees(e.target.value); setPage(1); }}
            style={{ width: 130 }}
          />
        </div>
      }
    >
      <Card>
        <Loading state={dues}>
          {(res) => {
            const list = res?.items ?? res ?? [];
            return list.length ? (
              <div className="stack">
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Learner</th><th>Since</th><th className="right">Due</th><th /></tr></thead>
                    <tbody>
                      {list.map((d) => (
                        <tr key={d.learner_id}>
                          <td><strong>{d.full_name}</strong><br /><span className="muted small">{d.phone}</span></td>
                          <td>{date(d.oldest_invoice)}</td>
                          <td className="right"><strong>{rupees(d.due_paise)}</strong></td>
                          <td className="right">
                            <a
                              className="btn btn-ghost btn-small"
                              target="_blank"
                              rel="noreferrer"
                              href={`https://wa.me/91${d.phone}?text=${encodeURIComponent(`FirstGear: Hello ${d.full_name.split(' ')[0]}, a balance of ${rupees(d.due_paise)} is due. You can pay by UPI, card or cash at the office. Thank you!`)}`}
                            >
                              Remind on WhatsApp
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {res?.total != null && <Pagination {...res} onPage={setPage} />}
              </div>
            ) : (
              <Empty>Nobody owes anything.</Empty>
            );
          }}
        </Loading>
      </Card>
    </Page>
  );
}

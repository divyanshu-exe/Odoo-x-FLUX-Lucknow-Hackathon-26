import { api } from '../../api.js';
import { date, rupees } from '../../format.js';
import { Card, Empty, Loading, Page, useAsync } from '../../ui.jsx';

// Who still owes us? Many pay half on joining and the rest before the test.
export default function DuesPage() {
  const dues = useAsync((signal) => api.get('/dues', undefined, { signal }), []);
  return (
    <Page title="Dues" subtitle="Learners with money still to pay, largest first.">
      <Card>
        <Loading state={dues}>
          {(list) =>
            list.length ? (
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
            ) : (
              <Empty>Nobody owes anything.</Empty>
            )
          }
        </Loading>
      </Card>
    </Page>
  );
}

import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { date, dateTime, label, rupees } from '../../format.js';
import Icon from '../../icons.jsx';
import { Alert, Badge, Card, Empty, Loading, Page, Stat, useAsync } from '../../ui.jsx';

// The learner's own invoices, instalment plan and payments.
export default function FeesPage() {
  const { user } = useAuth();
  const account = useAsync(
    (signal) => (user.learnerId ? api.get(`/learners/${user.learnerId}/account`, undefined, { signal }) : Promise.resolve(null)),
    [user.learnerId]
  );

  return (
    <Page title="Fees & payments" subtitle="Your invoices, instalments and payments. Open an invoice to pay by UPI or to print it.">
      {!user.learnerId ? (
        <Alert tone="warn">Your sign-in is not linked to a learner record yet. Please ask the front desk to link it.</Alert>
      ) : (
        <Loading state={account}>
          {(a) => {
            const paid = a.payments.reduce((s, p) => s + p.amount_paise, 0);
            const billed = a.invoices.reduce((s, i) => s + i.total_paise, 0);
            return (
              <>
                <div className="grid grid-3">
                  <Stat label="Balance due" value={rupees(a.totalDuePaise)} tone={a.totalDuePaise > 0 ? 'danger' : 'success'} hint={a.totalDuePaise > 0 ? 'UPI, card or cash' : 'nothing to pay'} />
                  <Stat label="Paid so far" value={rupees(paid)} tone="success" hint={`${a.payments.length} payment${a.payments.length === 1 ? '' : 's'}`} />
                  <Stat label="Invoiced" value={rupees(billed)} hint={`${a.invoices.length} invoice${a.invoices.length === 1 ? '' : 's'}, incl. GST`} />
                </div>

                <div className="grid grid-2">
                  <Card title="Instalment plan">
                    {a.instalments.length ? (
                      <ol className="fees-plan">
                        {a.instalments.map((i) => (
                          <li key={i.seq} className={i.paid ? 'is-paid' : ''}>
                            <span className="fees-plan-dot"><Icon name={i.paid ? 'check' : 'clock'} size={16} /></span>
                            <div>
                              <strong>{label(i.due_event)}</strong>
                              <span className="muted small">{rupees(i.amount_paise)}</span>
                            </div>
                            <Badge tone={i.paid ? 'success' : 'warn'}>{i.paid ? 'Paid' : 'Due'}</Badge>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <Empty>No instalment plan on your course.</Empty>
                    )}
                  </Card>

                  <Card title="Invoices">
                    {a.invoices.length ? (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Invoice</th><th className="right">Total</th><th className="right">Status</th></tr></thead>
                          <tbody>
                            {a.invoices.map((i) => (
                              <tr key={i.id}>
                                <td>
                                  <Link to={`/invoices/${i.id}`}><strong>{i.number}</strong></Link>
                                  <div className="muted small">{date(i.issued_at)}</div>
                                </td>
                                <td className="right">{rupees(i.total_paise)}</td>
                                <td className="right">
                                  {i.due_paise > 0 ? <Badge tone="warn">{rupees(i.due_paise)} due</Badge> : <Badge tone="success">Paid</Badge>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <Empty>No invoices yet.</Empty>
                    )}
                  </Card>
                </div>

                <Card title="Payments">
                  {a.payments.length ? (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Received</th><th>Mode</th><th>Reference</th><th className="right">Amount</th></tr></thead>
                        <tbody>
                          {[...a.payments].reverse().map((p) => (
                            <tr key={p.id}>
                              <td>{dateTime(p.received_at)}</td>
                              <td><Badge>{label(p.mode)}</Badge></td>
                              <td className="muted small">{p.reference ?? '—'}</td>
                              <td className="right"><strong>{rupees(p.amount_paise)}</strong></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <Empty>No payments recorded yet.</Empty>
                  )}
                </Card>
              </>
            );
          }}
        </Loading>
      )}
    </Page>
  );
}

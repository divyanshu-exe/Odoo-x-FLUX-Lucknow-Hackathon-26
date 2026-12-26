import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { date, dateTime, label, rupees } from '../../format.js';
import { Badge, Button, Card, Loading, Page, useAsync } from '../../ui.jsx';

// GST tax invoice: school fees taxed at 9% CGST + 9% SGST; government fees
// shown apart as paid on the learner's behalf (not taxed).
export default function InvoicePage() {
  const { id } = useParams();
  const invoice = useAsync((signal) => api.get(`/invoices/${id}`, undefined, { signal }), [id]);
  return (
    <Loading state={invoice}>
      {(inv) => {
        const taxed = inv.lines.filter((l) => l.taxable);
        const govt = inv.lines.filter((l) => !l.taxable);
        return (
          <Page
            title={`Tax invoice ${inv.number}`}
            actions={
              <div className="row no-print">
                {inv.upiLink && <a className="btn btn-secondary" href={inv.upiLink}>Pay {rupees(inv.due_paise)} by UPI</a>}
                <Button onClick={() => window.print()}>Print / save PDF</Button>
              </div>
            }
          >
            <Card>
              <div className="grid grid-2">
                <div>
                  <h2>{inv.school.name}</h2>
                  <p className="small">{inv.school.address}<br />GSTIN {inv.school.gstin}</p>
                </div>
                <div className="right">
                  <p className="small">
                    Invoice {inv.number}<br />Date {date(inv.issued_at)}<br />Place of supply: Maharashtra (27)
                  </p>
                </div>
              </div>
              <p><strong>Bill to:</strong> {inv.full_name} · {inv.phone}{inv.address ? ` · ${inv.address}` : ''}</p>

              <h2>School fees</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Description</th><th>SAC</th><th className="right">Taxable value</th><th className="right">CGST 9%</th><th className="right">SGST 9%</th><th className="right">Amount</th></tr></thead>
                  <tbody>
                    {taxed.map((l) => (
                      <tr key={l.id}>
                        <td>{l.description}</td><td>{l.sac}</td>
                        <td className="right">{rupees(l.value_paise)}</td><td className="right">{rupees(l.cgst_paise)}</td>
                        <td className="right">{rupees(l.sgst_paise)}</td><td className="right">{rupees(l.amount_paise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {govt.length > 0 && (
                <>
                  <h2>Government fees paid on your behalf (not taxable)</h2>
                  <table>
                    <tbody>
                      {govt.map((l) => (
                        <tr key={l.id}><td>{l.description}</td><td className="right">{rupees(l.amount_paise)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}

              <table>
                <tbody>
                  <tr><td>Taxable value</td><td className="right">{rupees(inv.taxable_paise)}</td></tr>
                  <tr><td>CGST 9% + SGST 9%</td><td className="right">{rupees(inv.cgst_paise + inv.sgst_paise)}</td></tr>
                  {inv.pure_agent_paise > 0 && <tr><td>Government fees</td><td className="right">{rupees(inv.pure_agent_paise)}</td></tr>}
                  <tr><td><strong>Total</strong></td><td className="right"><strong>{rupees(inv.total_paise)}</strong></td></tr>
                  <tr><td>Paid</td><td className="right">{rupees(inv.paid_paise)}</td></tr>
                  <tr><td><strong>Balance due</strong></td><td className="right"><strong>{rupees(inv.due_paise)}</strong></td></tr>
                </tbody>
              </table>

              {inv.payments.length > 0 && (
                <p className="small">
                  Payments: {inv.payments.map((p) => <Badge key={p.id}>{dateTime(p.received_at)} · {label(p.mode)} {p.reference ?? ''} · {rupees(p.amount_paise)}</Badge>)}
                </p>
              )}
            </Card>
          </Page>
        );
      }}
    </Loading>
  );
}

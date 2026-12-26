import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { date, dateTime, label, rupees } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Loading, Page, useAsync, useDebouncedValue, useSubmit } from '../../ui.jsx';

// Any staff member finds a learner in seconds (fuzzy name or phone) and sees the whole history.
export default function LearnersPage() {
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  const query = useDebouncedValue(q).trim();
  const results = useAsync((signal) => (query ? api.get('/learners/search', { q: query }, { signal }) : Promise.resolve([])), [query]);

  return (
    <Page title="Learners" subtitle='Type a name (even misspelt: "arav" finds Aarav) or a phone number.'>
      <Card>
        <input autoFocus placeholder="Search learners" value={q} onChange={(e) => setQ(e.target.value)} />
        <Loading state={results}>
          {(list) =>
            list.length ? (
              <div className="table-wrap">
                <table>
                  <tbody>
                    {list.map((l) => (
                      <tr key={l.id} onClick={() => setSelected(l.id)} style={{ cursor: 'pointer' }} className={selected === l.id ? 'highlight' : ''}>
                        <td><strong>{l.full_name}</strong><br /><span className="muted small">{l.phone}</span></td>
                        <td>{l.course_name ?? '—'}</td>
                        <td>{l.lessons_included ? `${l.used}/${l.lessons_included} lessons` : ''}</td>
                        <td className="right">{l.due_paise > 0 ? <Badge tone="warn">Due {rupees(l.due_paise)}</Badge> : <Badge tone="success">Paid up</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : query && !results.loading ? <Empty>No match.</Empty> : null
          }
        </Loading>
      </Card>
      {selected && <LearnerDetail key={selected} learnerId={selected} />}
    </Page>
  );
}

function LearnerDetail({ learnerId }) {
  const profile = useAsync(() => api.get(`/learners/${learnerId}/profile`), [learnerId]);
  const account = useAsync(() => api.get(`/learners/${learnerId}/account`), [learnerId]);
  const history = useAsync(() => api.get(`/learners/${learnerId}/history`), [learnerId]);
  const [payment, setPayment] = useState({ amount: '', mode: 'UPI', reference: '' });
  const [notice, setNotice] = useState(null);
  const pay = useSubmit(async () => {
    const r = await api.post('/payments', {
      learnerId,
      amountPaise: Math.round(Number(payment.amount) * 100),
      mode: payment.mode,
      reference: payment.reference || undefined,
    });
    setNotice(`Payment saved and split across ${r.allocations.length} invoice(s). Balance ${rupees(r.balancePaise)}. Receipt SMS queued.`);
    setPayment({ amount: '', mode: 'UPI', reference: '' });
    account.reload();
    history.reload();
  });

  return (
    <div className="grid grid-2">
      <Card title="Profile">
        <Loading state={profile}>
          {(p) => (
            <div className="stack">
              <p>
                <strong>{p.full_name}</strong> · {p.phone}<br />
                {p.dob && <>Born {date(p.dob)} (age {p.eligibility.age}) · </>}{p.address}
              </p>
              <p>
                {p.course_name ?? 'No active course'}
                {p.lessons_included > 0 && <> · {p.used} used, {p.booked} booked, {p.left_to_book} left to book</>}
              </p>
              <div className="row">
                {p.wants_woman_instructor && <Badge tone="info">Woman instructor</Badge>}
                {p.parent_can_view && <Badge tone="success">Parent may view progress</Badge>}
                {p.eligibility?.needsMedicalCertificate && <Badge tone="warn">Medical certificate needed</Badge>}
              </div>
              {p.guardians.map((g) => <p key={g.phone} className="small">{label(g.relation)}: {g.full_name} · {g.phone}{g.is_payer ? ' (pays)' : ''}</p>)}
            </div>
          )}
        </Loading>
      </Card>

      <Card title="Account">
        <Loading state={account}>
          {(a) => (
            <div className="stack">
              <p>Total due: <strong>{rupees(a.totalDuePaise)}</strong></p>
              {a.instalments.length > 0 && (
                <p className="small">
                  {a.instalments.map((i) => (
                    <Badge key={i.seq} tone={i.paid ? 'success' : 'warn'}>{label(i.due_event)}: {rupees(i.amount_paise)} {i.paid ? 'paid' : 'due'}</Badge>
                  ))}
                </p>
              )}
              <table>
                <tbody>
                  {a.invoices.map((i) => (
                    <tr key={i.id}>
                      <td><Link to={`/invoices/${i.id}`}>{i.number}</Link><br /><span className="muted small">{date(i.issued_at)}</span></td>
                      <td className="right">{rupees(i.total_paise)}</td>
                      <td className="right">{i.due_paise > 0 ? <Badge tone="warn">{rupees(i.due_paise)} due</Badge> : <Badge tone="success">Paid</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {a.totalDuePaise > 0 && (
                <div className="stack">
                  {notice && <Alert tone="success">{notice}</Alert>}
                  <div className="form-grid">
                    <Field label="Amount (₹)" error={pay.fields.amountPaise}><input inputMode="decimal" value={payment.amount} onChange={(e) => setPayment({ ...payment, amount: e.target.value })} /></Field>
                    <Field label="Mode">
                      <select value={payment.mode} onChange={(e) => setPayment({ ...payment, mode: e.target.value })}>
                        <option value="UPI">UPI</option><option value="CASH">Cash</option><option value="CARD">Card</option>
                      </select>
                    </Field>
                    {payment.mode !== 'CASH' && (
                      <Field label={payment.mode === 'UPI' ? 'UTR number' : 'Card slip number'} error={pay.fields.reference}>
                        <input value={payment.reference} onChange={(e) => setPayment({ ...payment, reference: e.target.value })} />
                      </Field>
                    )}
                  </div>
                  <ErrorBox error={pay.error} />
                  <div><Button busy={pay.busy} onClick={() => pay.submit()}>Record payment</Button></div>
                </div>
              )}
            </div>
          )}
        </Loading>
      </Card>

      <Card title="History with the school" className="span-2">
        <Loading state={history}>
          {(h) => (
            <table>
              <tbody>
                {h.map((e, i) => (
                  <tr key={i}><td className="small muted" style={{ width: 170 }}>{dateTime(e.at)}</td><td><Badge>{label(e.type)}</Badge> {e.text}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Loading>
      </Card>
    </div>
  );
}

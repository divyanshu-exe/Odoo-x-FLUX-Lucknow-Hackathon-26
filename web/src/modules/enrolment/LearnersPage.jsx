import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { date, dateTime, label, rupees } from '../../format.js';
import { Alert, Badge, Button, Card, Empty, ErrorBox, Field, Loading, Page, Pagination, useAsync, useDebouncedValue, useSubmit } from '../../ui.jsx';

// Any staff member finds a learner in seconds (fuzzy name or phone) and sees the whole history.
export default function LearnersPage() {
  const [q, setQ] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [dueOnly, setDueOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const query = useDebouncedValue(q).trim();
  const results = useAsync(
    (signal) =>
      api.get(
        '/learners/search',
        { q: query, courseCode: courseCode || undefined, dueOnly: dueOnly || undefined, page, pageSize: 15 },
        { signal }
      ),
    [query, courseCode, dueOnly, page]
  );

  return (
    <Page title="Learners" subtitle='Type a name (even misspelt: "arav" finds Aarav) or a phone number.'>
      <Card>
        <div className="filter-bar">
          <input
            autoFocus
            type="search"
            placeholder="Search learners by name or phone"
            aria-label="Search learners"
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
          />
          <select value={courseCode} onChange={(e) => { setCourseCode(e.target.value); setPage(1); }} aria-label="Filter by course">
            <option value="">All courses</option>
            <option value="CAR_L">Car Learner</option>
            <option value="CAR_LIC">Car + Licence</option>
            <option value="TW">Two-Wheeler</option>
            <option value="REFRESHER">Refresher</option>
          </select>
          <label className="check">
            <input type="checkbox" checked={dueOnly} onChange={(e) => { setDueOnly(e.target.checked); setPage(1); }} />
            With dues only
          </label>
        </div>
        <Loading state={results}>
          {(res) => {
            const list = res?.items ?? res ?? [];
            return list.length ? (
              <div className="stack">
                <div className="table-wrap">
                  <table>
                    <tbody>
                      {list.map((l) => (
                        <tr key={l.id} onClick={() => setSelected(l.id)} className={`is-clickable${selected === l.id ? ' is-selected' : ''}`}>
                          <td>
                            {/* The row handles the click; the button lets keyboard users open it too. */}
                            <button type="button" className="cell-button" aria-pressed={selected === l.id}><strong>{l.full_name}</strong></button>
                            <br /><span className="muted small">{l.phone}</span>
                          </td>
                          <td>{l.course_name ?? '—'}</td>
                          <td>{l.lessons_included ? `${l.used}/${l.lessons_included} lessons` : ''}</td>
                          <td className="right">{l.due_paise > 0 ? <Badge tone="warn">Due {rupees(l.due_paise)}</Badge> : <Badge tone="success">Paid up</Badge>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {res?.total != null && <Pagination {...res} onPage={setPage} />}
              </div>
            ) : !results.loading ? <Empty>No matching learners.</Empty> : null;
          }}
        </Loading>
      </Card>
      {selected && <LearnerDetail key={selected} learnerId={selected} />}
    </Page>
  );
}

function LearnerDetail({ learnerId }) {
  const [invPage, setInvPage] = useState(1);
  const [histType, setHistType] = useState('');
  const [histPage, setHistPage] = useState(1);
  const profile = useAsync((signal) => api.get(`/learners/${learnerId}/profile`, undefined, { signal }), [learnerId]);
  const account = useAsync((signal) => api.get(`/learners/${learnerId}/account`, undefined, { signal }), [learnerId]);
  const history = useAsync(
    (signal) => api.get(`/learners/${learnerId}/history`, { type: histType || undefined, page: histPage, pageSize: 10 }, { signal }),
    [learnerId, histType, histPage]
  );
  const [notice, setNotice] = useState(null);

  function paid(r) {
    setNotice(`Payment saved and split across ${r.allocations.length} invoice(s). Balance ${rupees(r.balancePaise)}. Receipt SMS queued.`);
    account.reload();
    history.reload();
  }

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
              {(() => {
                const invSize = 5;
                const invTotal = a.invoices.length;
                const invTotalPages = Math.max(1, Math.ceil(invTotal / invSize));
                const invRows = a.invoices.slice((invPage - 1) * invSize, invPage * invSize);
                return (
                  <div className="stack">
                    <table>
                      <tbody>
                        {invRows.map((i) => (
                          <tr key={i.id}>
                            <td><Link to={`/invoices/${i.id}`}>{i.number}</Link><br /><span className="muted small">{date(i.issued_at)}</span></td>
                            <td className="right">{rupees(i.total_paise)}</td>
                            <td className="right">{i.due_paise > 0 ? <Badge tone="warn">{rupees(i.due_paise)} due</Badge> : <Badge tone="success">Paid</Badge>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {invTotal > invSize && (
                      <Pagination page={invPage} totalPages={invTotalPages} total={invTotal} pageSize={invSize} onPage={setInvPage} />
                    )}
                  </div>
                );
              })()}
              {notice && <Alert tone="success">{notice}</Alert>}
              {a.totalDuePaise > 0 && <PaymentForm learnerId={learnerId} onPaid={paid} />}
            </div>
          )}
        </Loading>
      </Card>

      <Card
        title="History with the school"
        className="span-2"
        actions={
          <select value={histType} onChange={(e) => { setHistType(e.target.value); setHistPage(1); }} aria-label="Filter history by type">
            <option value="">All events</option>
            <option value="ENQUIRY">Enquiry</option>
            <option value="ENROLLED">Enrolled</option>
            <option value="LESSON">Lesson</option>
            <option value="INVOICE">Invoice</option>
            <option value="PAYMENT">Payment</option>
          </select>
        }
      >
        <Loading state={history}>
          {(res) => {
            const rows = res?.items ?? res ?? [];
            return rows.length ? (
              <div className="stack">
                <table>
                  <tbody>
                    {rows.map((e, i) => (
                      <tr key={i}><td className="small muted history-when">{dateTime(e.at)}</td><td><Badge>{label(e.type)}</Badge> {e.text}</td></tr>
                    ))}
                  </tbody>
                </table>
                {res?.total != null && <Pagination {...res} onPage={setHistPage} />}
              </div>
            ) : (
              <Empty>No history events match.</Empty>
            );
          }}
        </Loading>
      </Card>
    </div>
  );
}

// Holds its own state, so typing an amount re-renders this form only, not the
// profile, invoices and history around it.
function PaymentForm({ learnerId, onPaid }) {
  const [payment, setPayment] = useState({ amount: '', mode: 'UPI', reference: '' });
  const set = (k) => (e) => {
    const value = e.target.value;
    setPayment((p) => ({ ...p, [k]: value }));
  };
  const pay = useSubmit(async () => {
    const r = await api.post('/payments', {
      learnerId,
      amountPaise: Math.round(Number(payment.amount) * 100),
      mode: payment.mode,
      reference: payment.reference || undefined,
    });
    setPayment({ amount: '', mode: 'UPI', reference: '' });
    onPaid(r);
  });

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        pay.submit();
      }}
    >
      <div className="form-grid">
        <Field label="Amount (₹)" error={pay.fields.amountPaise}><input inputMode="decimal" value={payment.amount} onChange={set('amount')} placeholder="e.g. 3500" /></Field>
        <Field label="Mode">
          <select value={payment.mode} onChange={set('mode')}>
            <option value="UPI">UPI</option><option value="CASH">Cash</option><option value="CARD">Card</option>
          </select>
        </Field>
        {payment.mode !== 'CASH' && (
          <Field label={payment.mode === 'UPI' ? 'UTR number' : 'Card slip number'} error={pay.fields.reference}>
            <input value={payment.reference} onChange={set('reference')} placeholder={payment.mode === 'UPI' ? 'e.g. 412345678901' : 'e.g. 884210'} />
          </Field>
        )}
      </div>
      <ErrorBox error={pay.error} />
      <div><Button type="submit" busy={pay.busy}>Record payment</Button></div>
    </form>
  );
}

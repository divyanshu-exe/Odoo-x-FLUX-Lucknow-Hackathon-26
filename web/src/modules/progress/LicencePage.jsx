import { useState } from 'react';
import { api } from '../../api.js';
import { addDays, date, dateTime, istIso, label, todayIST } from '../../format.js';
import { Alert, Badge, Button, Card, Loading, Page, useAsync } from '../../ui.jsx';

const STAGES = ['DOCS_PENDING', 'LL_APPLIED', 'LL_ISSUED', 'DL_TEST_BOOKED', 'DL_FAILED', 'DL_PASSED'];

// Where every learner stands, from documents to test passed. No learner's licence runs out unnoticed.
export default function LicencePage() {
  const board = useAsync(() => api.get('/licence/board'), []);
  const [notice, setNotice] = useState(null);

  async function act(fn, ok) {
    try {
      const r = await fn();
      setNotice({ tone: 'success', text: typeof ok === 'function' ? ok(r) : ok });
      board.reload();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }

  const recordLl = (c) => {
    const issued = window.prompt("Learner's licence issue date (YYYY-MM-DD):", todayIST());
    if (issued) act(() => api.patch(`/licence/cases/${c.id}`, { stage: 'LL_ISSUED', llIssuedOn: issued }), "Learner's licence recorded. Driving test allowed after 30 days.");
  };
  const bookTest = (c) => {
    const day = window.prompt('Driving test date (YYYY-MM-DD):', addDays(todayIST(), 7));
    if (!day) return;
    const at = window.prompt('Reporting time at the RTO track (HH:MM, on the quarter hour):', '09:30');
    if (at) act(() => api.post(`/licence/cases/${c.id}/tests`, { slotAt: istIso(day, at) }), (r) => `Test booked. ${r.vehicle} (the car they practised in) is reserved with ${r.instructor}.`);
  };
  const result = (c, testId, outcome) => {
    const items = outcome === 'FAIL' ? window.prompt('What went wrong? (comma separated)', 'Gradient: rolled back') : null;
    if (outcome === 'FAIL' && items === null) return;
    act(
      () => api.post(`/licence/tests/${testId}/result`, { result: outcome, failedItems: items ? items.split(',').map((s) => s.trim()).filter(Boolean) : undefined }),
      (r) => (outcome === 'PASS' ? 'Passed! Review request and next-course offer sent.' : `Recorded. Earliest retest ${date(r.retestFrom)}${r.retestPossible ? '' : ' — after the LL expires!'}`)
    );
  };

  return (
    <Page
      title="Licence timeline"
      subtitle="LL valid 6 months, driving test from day 30, retest after 7 days. The database enforces all three."
      actions={<Button variant="secondary" onClick={() => act(() => api.post('/licence/alerts/run'), (r) => `${r.queued} expiry reminder(s) queued.`)}>Send expiry reminders</Button>}
    >
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <Loading state={board}>
        {(b) => (
          <>
            {b.alerts.map((a) => (
              <Alert key={a.caseId} tone="danger">
                <strong>{a.learner}</strong>: learner's licence expires in {a.daysToExpiry} days ({date(a.llValidTill)}) and no driving test is booked.
              </Alert>
            ))}
            <div className="kanban">
              {STAGES.map((stage) => (
                <div key={stage} className="kanban-col">
                  <h3>{label(stage)}</h3>
                  {b.cases.filter((c) => c.stage === stage).map((c) => {
                    const testId = c.next_test_id ?? c.pending_test_id;
                    return (
                      <div key={c.id} className="kcard">
                        <strong>{c.full_name}</strong>
                        <span className="muted">{c.class} · {c.course_name ?? '—'}</span>
                        {c.ll_test_on && stage === 'LL_APPLIED' && <span>LL test {date(c.ll_test_on)}</span>}
                        {c.ll_valid_till && (
                          <span>
                            LL till {date(c.ll_valid_till)}{' '}
                            <Badge tone={c.days_to_expiry <= 15 ? 'danger' : c.days_to_expiry <= 30 ? 'warn' : 'neutral'}>{c.days_to_expiry} days</Badge>
                          </span>
                        )}
                        {c.days_to_eligible > 0 && stage === 'LL_ISSUED' && <span>Test allowed from {date(c.dl_eligible_on)}</span>}
                        {c.next_test_at && <span>Test {dateTime(c.next_test_at)} · {c.next_test_vehicle}</span>}
                        {c.last_result && <span>Last: <Badge tone={c.last_result === 'PASS' ? 'success' : 'danger'}>{c.last_result}</Badge> {c.last_failed_items?.join(', ')}</span>}
                        <div className="row">
                          {stage === 'LL_APPLIED' && <Button small variant="secondary" onClick={() => recordLl(c)}>LL issued</Button>}
                          {['LL_ISSUED', 'DL_FAILED'].includes(stage) && <Button small onClick={() => bookTest(c)}>Book test</Button>}
                          {stage === 'DL_TEST_BOOKED' && testId && (
                            <>
                              <Button small onClick={() => result(c, testId, 'PASS')}>Pass</Button>
                              <Button small variant="danger" onClick={() => result(c, testId, 'FAIL')}>Fail</Button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </>
        )}
      </Loading>
    </Page>
  );
}

import { useCallback, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { DAY, IST_OFFSET_MS, addDays, date, dateTime, istDay, istIso, istMs, label, monthName, todayIST } from '../../format.js';
import Gantt from '../../gantt.jsx';
import { Alert, Badge, Button, Card, Loading, Page, Pagination, useAsync, useDebouncedValue } from '../../ui.jsx';
import './progress.css';

const STAGES = ['DOCS_PENDING', 'LL_APPLIED', 'LL_ISSUED', 'DL_TEST_BOOKED', 'DL_FAILED', 'DL_PASSED'];

// Where every learner stands, from documents to test passed. No learner's licence runs out unnoticed.
export default function LicencePage() {
  const [q, setQ] = useState('');
  const [classCode, setClassCode] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(q).trim();
  const board = useAsync(
    (signal) =>
      api.get(
        '/licence/board',
        {
          q: search || undefined,
          classCode: classCode || undefined,
          stage: stageFilter || undefined,
          expiringOnly: expiringOnly || undefined,
          page,
          pageSize: 15,
        },
        { signal }
      ),
    [search, classCode, stageFilter, expiringOnly, page]
  );
  const [view, setView] = useState('timeline');
  const [notice, setNotice] = useState(null);
  const { reload } = board;

  const act = useCallback(async (fn, ok) => {
    try {
      const r = await fn();
      setNotice({ tone: 'success', text: typeof ok === 'function' ? ok(r) : ok });
      reload();
    } catch (err) {
      setNotice({ tone: 'danger', text: err.message });
    }
  }, [reload]);

  // Stable handlers, so the memoised timeline rows are not rebuilt on every render.
  const actions = useMemo(() => ({
    recordLl(c) {
      const issued = window.prompt("Learner's licence issue date (YYYY-MM-DD):", todayIST());
      if (issued) act(() => api.patch(`/licence/cases/${c.id}`, { stage: 'LL_ISSUED', llIssuedOn: issued }), "Learner's licence recorded. Driving test allowed after 30 days.");
    },
    bookTest(c) {
      const day = window.prompt('Driving test date (YYYY-MM-DD):', addDays(todayIST(), 7));
      if (!day) return;
      const at = window.prompt('Reporting time at the RTO track (HH:MM, on the quarter hour):', '09:30');
      if (at) act(() => api.post(`/licence/cases/${c.id}/tests`, { slotAt: istIso(day, at) }), (r) => `Test booked. ${r.vehicle} (the car they practised in) is reserved with ${r.instructor}.`);
    },
    result(c, testId, outcome) {
      const items = outcome === 'FAIL' ? window.prompt('What went wrong? (comma separated)', 'Gradient: rolled back') : null;
      if (outcome === 'FAIL' && items === null) return;
      act(
        () => api.post(`/licence/tests/${testId}/result`, { result: outcome, failedItems: items ? items.split(',').map((s) => s.trim()).filter(Boolean) : undefined }),
        (r) => (outcome === 'PASS' ? 'Passed! Review request and next-course offer sent.' : `Recorded. Earliest retest ${date(r.retestFrom)}${r.retestPossible ? '' : ' — after the LL expires!'}`)
      );
    },
  }), [act]);

  const timeline = useMemo(() => (board.data ? buildTimeline(board.data.cases, actions) : null), [board.data, actions]);

  return (
    <Page
      title="Licence timeline"
      subtitle="LL valid 6 months, driving test from day 30, retest after 7 days. The database enforces all three."
      actions={
        <>
          <span className="btn-group" role="group" aria-label="View">
            <Button variant={view === 'timeline' ? 'primary' : 'ghost'} aria-pressed={view === 'timeline'} onClick={() => setView('timeline')}>Timeline</Button>
            <Button variant={view === 'board' ? 'primary' : 'ghost'} aria-pressed={view === 'board'} onClick={() => setView('board')}>Board</Button>
          </span>
          <Button variant="secondary" onClick={() => act(() => api.post('/licence/alerts/run'), (r) => `${r.queued} expiry reminder(s) queued.`)}>Send expiry reminders</Button>
        </>
      }
    >
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      <Card>
        <div className="filter-bar">
          <input
            type="search"
            placeholder="Search learner name or phone"
            aria-label="Search licence cases"
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
          />
          <select value={classCode} onChange={(e) => { setClassCode(e.target.value); setPage(1); }} aria-label="Filter by class">
            <option value="">All classes</option>
            <option value="LMV">LMV (Car)</option>
            <option value="MCWG">MCWG (Two-wheeler)</option>
          </select>
          <select value={stageFilter} onChange={(e) => { setStageFilter(e.target.value); setPage(1); }} aria-label="Filter by stage">
            <option value="">All stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>{label(s)}</option>
            ))}
          </select>
          <label className="check">
            <input type="checkbox" checked={expiringOnly} onChange={(e) => { setExpiringOnly(e.target.checked); setPage(1); }} />
            Expiring within 30 days
          </label>
        </div>
      </Card>
      <Loading state={board}>
        {(b) => (
          <>
            {b.alerts.map((a) => (
              <Alert key={a.caseId} tone="danger">
                <strong>{a.learner}</strong>: learner's licence expires in {a.daysToExpiry} days ({date(a.llValidTill)}) and no driving test is booked.
              </Alert>
            ))}
            {view === 'timeline' ? (
              <Card>
                <div className="legend">
                  <span><i className="lc-wait" />Wait 30 days after LL</span>
                  <span><i className="lc-window" />Driving test allowed</span>
                  <span><i className="lc-urgent" />LL expires within 30 days, no test booked</span>
                  <span><i className="lc-lock" />No retest for 7 days</span>
                  <span><i className="lc-past" />Licence done</span>
                  <span><i className="lc-key lc-mk-ll" />LL test</span>
                  <span><i className="lc-key lc-mk-test" />Driving test booked</span>
                  <span><i className="lc-key lc-mk-pending" />Result not recorded</span>
                  <span><i className="lc-key lc-mk-pass" />Test passed</span>
                  <span><i className="lc-key lc-mk-fail" />Test failed</span>
                  <span><i className="legend-now" />Today</span>
                </div>
                <Gantt
                  className="lc-gantt"
                  label="Licence windows of every learner"
                  from={timeline.from}
                  to={timeline.to}
                  ticks={timeline.ticks}
                  rows={timeline.rows}
                  showNow
                  labelWidth={290}
                  minTrackWidth={760}
                  empty={<p className="gantt-empty muted">No licence cases yet.</p>}
                />
                {b.pagination && <Pagination {...b.pagination} onPage={setPage} />}
              </Card>
            ) : (
              <div className="stack">
                <div className="kanban">
                  {STAGES.map((stage) => {
                    const cases = b.cases.filter((c) => c.stage === stage);
                    return (
                    <div key={stage} className="kanban-col">
                      <h3>{label(stage)} <small>{cases.length}</small></h3>
                      {cases.map((c) => (
                        <div key={c.id} className={`kcard${urgency(c)}`}>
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
                          <div className="row"><CaseActions c={c} actions={actions} /></div>
                        </div>
                      ))}
                    </div>
                    );
                  })}
                </div>
                {b.pagination && <Pagination {...b.pagination} onPage={setPage} />}
              </div>
            )}
          </>
        )}
      </Loading>
    </Page>
  );
}

// A coloured edge on a board card whose learner's licence is running out
// (same thresholds as its "days" badge). Passed cases no longer need it.
function urgency(c) {
  if (!c.ll_valid_till || c.stage === 'DL_PASSED') return '';
  if (c.days_to_expiry <= 15) return ' is-danger';
  if (c.days_to_expiry <= 30) return ' is-warn';
  return '';
}

// The next step for a case, the same on the board and on the timeline.
function CaseActions({ c, actions }) {
  const testId = c.next_test_id ?? c.pending_test_id;
  if (c.stage === 'LL_APPLIED') return <Button small variant="secondary" onClick={() => actions.recordLl(c)}>LL issued</Button>;
  if (c.stage === 'LL_ISSUED' || c.stage === 'DL_FAILED') return <Button small onClick={() => actions.bookTest(c)}>Book test</Button>;
  if (c.stage === 'DL_TEST_BOOKED' && testId) {
    return (
      <>
        <Button small onClick={() => actions.result(c, testId, 'PASS')}>Pass</Button>
        <Button small variant="danger" onClick={() => actions.result(c, testId, 'FAIL')}>Fail</Button>
      </>
    );
  }
  return null;
}

// One row per licence case: the 30-day wait after the learner's licence, the
// window in which the driving test is allowed (red when it is closing with no
// test booked), the 7-day retest lock after a fail, and the test dates.
function buildTimeline(cases, actions) {
  const today = istMs(todayIST());
  const moments = [];
  for (const c of cases) {
    for (const d of [c.ll_issued_on, c.ll_valid_till, c.ll_test_on]) if (d) moments.push(istMs(d));
    for (const t of [c.next_test_at, c.last_test_at, c.pending_test_at]) if (t) moments.push(Date.parse(t));
  }
  // Fit the data, but always show a little history and the coming weeks; at most ~7 months either side.
  const from = Math.max(today - 210 * DAY, Math.min(today - 14 * DAY, ...moments) - 3 * DAY);
  const to = Math.min(today + 210 * DAY, Math.max(today + 45 * DAY, ...moments) + 4 * DAY);

  const rows = cases.map((c) => {
    const bars = [];
    const markers = [];
    const passed = c.stage === 'DL_PASSED';
    if (c.ll_issued_on && c.ll_valid_till) {
      const eligible = istMs(c.dl_eligible_on);
      const expires = istMs(c.ll_valid_till) + DAY; // valid through that whole day
      bars.push({
        id: `wait-${c.id}`, from: istMs(c.ll_issued_on), to: eligible, passive: true,
        className: passed ? 'lc-past' : 'lc-wait', text: passed ? null : '30-day wait',
        title: `LL issued ${date(c.ll_issued_on)}. Driving test allowed from ${date(c.dl_eligible_on)}.`,
      });
      if (passed) {
        // Once passed, the rest of the LL window no longer matters: stop at the pass.
        const passedAt = c.last_result === 'PASS' && c.last_test_at ? Date.parse(c.last_test_at) : expires;
        bars.push({ id: `window-${c.id}`, from: eligible, to: Math.max(eligible, passedAt), passive: true, className: 'lc-past', title: `Passed ${date(passedAt)}.` });
      } else {
        // After a fail: the window so far is history, then 7 days with no retest,
        // then the part of the window that is still open.
        let open = eligible;
        if (c.stage === 'DL_FAILED' && c.last_result === 'FAIL' && c.last_test_at) {
          const failedAt = Date.parse(c.last_test_at);
          open = Math.max(eligible, failedAt + 7 * DAY);
          if (failedAt > eligible) bars.push({ id: `tried-${c.id}`, from: eligible, to: failedAt, passive: true, className: 'lc-past', title: 'Before the failed test.' });
          bars.push({ id: `lock-${c.id}`, from: failedAt, to: Math.min(open, expires), passive: true, className: 'lc-lock', title: `No retest until ${date(failedAt + 7 * DAY)} (7 days after the failed test).` });
        }
        if (open < expires) {
          const urgent = !c.next_test_id && c.days_to_expiry <= 30;
          bars.push({
            id: `window-${c.id}`, from: open, to: expires, passive: true,
            className: urgent ? 'lc-urgent' : 'lc-window',
            text: c.days_to_expiry < 0 ? 'LL expired' : `Test allowed · ${c.days_to_expiry} days left`,
            title: `Driving test allowed ${date(open)} – ${date(c.ll_valid_till)} (LL valid till).`,
          });
        }
      }
    }
    if (c.ll_test_on && c.stage === 'LL_APPLIED') {
      markers.push({ id: `ll-${c.id}`, at: istMs(c.ll_test_on, '12:00'), className: 'lc-mk-ll', title: `LL test ${date(c.ll_test_on)}` });
    }
    if (c.last_test_at && c.last_result) {
      markers.push({
        id: `last-${c.id}`, at: Date.parse(c.last_test_at), className: c.last_result === 'PASS' ? 'lc-mk-pass' : 'lc-mk-fail',
        title: `${label(c.last_result)} ${date(c.last_test_at)}${c.last_failed_items?.length ? `: ${c.last_failed_items.join(', ')}` : ''}`,
      });
    }
    if (c.pending_test_at) {
      markers.push({ id: `pending-${c.id}`, at: Date.parse(c.pending_test_at), className: 'lc-mk-pending', title: `Test ${dateTime(c.pending_test_at)}: result not recorded yet` });
    }
    if (c.next_test_at) {
      markers.push({ id: `next-${c.id}`, at: Date.parse(c.next_test_at), className: 'lc-mk-test', title: `Driving test ${dateTime(c.next_test_at)}${c.next_test_vehicle ? ` · ${c.next_test_vehicle}` : ''}` });
    }
    return {
      id: c.id,
      label: c.full_name,
      sub: `${c.class} · ${label(c.stage)}${c.course_name ? ` · ${c.course_name}` : ''}`,
      bars,
      markers,
      aside: <CaseActions c={c} actions={actions} />,
    };
  });

  return { from, to, ticks: calendarTicks(from, to), rows };
}

// Month starts (labelled) and Mondays (light lines) between from and to.
function calendarTicks(from, to) {
  const ticks = [];
  const seen = new Set();
  let [y, m] = istDay(from).split('-').map(Number);
  for (;;) {
    const at = istMs(`${y}-${String(m).padStart(2, '0')}-01`);
    if (at > to) break;
    if (at >= from) {
      // The year goes on the first label and on every January.
      ticks.push({ at, major: true, label: !seen.size || m === 1 ? `${monthName(at)} ${y}` : monthName(at) });
      seen.add(at);
    }
    [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
  }
  const weekday = new Date(from + IST_OFFSET_MS).getUTCDay(); // 0 = Sunday
  for (let at = istMs(istDay(from)) + ((8 - weekday) % 7) * DAY; at <= to; at += 7 * DAY) {
    if (!seen.has(at)) ticks.push({ at });
  }
  return ticks;
}

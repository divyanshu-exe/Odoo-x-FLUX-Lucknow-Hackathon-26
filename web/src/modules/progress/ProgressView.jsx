import { date, dateTime, label } from '../../format.js';
import { Badge, Card, ProgressBar, Statusbar } from '../../ui.jsx';
import './progress.css';

export function Meter({ rating }) {
  return (
    <span className={`meter ${rating && rating < 3 ? 'weak' : ''}`} title={rating ? `${rating}/4` : 'not started'}>
      {[1, 2, 3, 4].map((n) => <span key={n} className={rating >= n ? 'on' : ''} />)}
    </span>
  );
}

// The stages of a licence case, shown the way Odoo shows a record's stages.
// A failed test sits on "Driving test", drawn in red, until the retest.
// Short labels, so all five fit in a narrow card on a phone.
export const LICENCE_STEPS = [
  { key: 'DOCS_PENDING', label: 'Docs' },
  { key: 'LL_APPLIED', label: 'LL applied' },
  { key: 'LL_ISSUED', label: 'LL issued' },
  { key: 'DL_TEST_BOOKED', label: 'Test' },
  { key: 'DL_PASSED', label: 'Licence' },
];

export function LicenceStages({ stage }) {
  return (
    <Statusbar
      steps={LICENCE_STEPS}
      current={stage === 'DL_FAILED' ? 'DL_TEST_BOOKED' : stage}
      failed={stage === 'DL_FAILED'}
      label="Licence stage"
    />
  );
}

// Shared by the staff progress page and the parent's public link.
export default function ProgressView({ skills, nextFocus, balance, nextLesson, licence }) {
  const started = skills.filter((s) => s.rating != null).length;
  const testReady = skills.filter((s) => s.rating >= 4).length;
  return (
    <div className="grid grid-2 progress-grid">
      <Card title="Skills" actions={<span className="muted small">{started} started · {testReady} test-ready</span>}>
        <div>
          {skills.map((s) => (
            <div key={s.name} className="skill-row">
              <span>{s.name} {(s.on_rto_test ?? s.onRtoTest) && <Badge tone="warn">RTO test</Badge>}</span>
              <Meter rating={s.rating} />
            </div>
          ))}
        </div>
      </Card>
      <Card title="At a glance">
        {balance?.included > 0 && (
          <div className="stack stack-tight">
            <p>Lessons: <strong>{balance.used}</strong> of {balance.included} used, {balance.booked} booked.</p>
            <ProgressBar value={balance.used} extra={balance.booked} max={balance.included} label="Lessons used and booked" />
          </div>
        )}
        <p><strong>Practise next:</strong> {nextFocus.map((f) => (typeof f === 'string' ? f : f.name)).join(', ')}</p>
        {nextLesson && <p>Next lesson: {dateTime(nextLesson.starts_at)} with {nextLesson.instructor_name} ({nextLesson.vehicle_code})</p>}
        {licence && (
          <div className="stack stack-tight">
            <LicenceStages stage={licence.stage} />
            <p className="small">
              {licence.stage === 'DL_FAILED' && <Badge tone="danger">{label(licence.stage)}</Badge>}
              {licence.ll_valid_till && <>LL valid till {date(licence.ll_valid_till)}. </>}
              {licence.dl_eligible_on && <>Driving test from {date(licence.dl_eligible_on)}. </>}
              {licence.next_test_at && <>Test booked {dateTime(licence.next_test_at)}.</>}
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}

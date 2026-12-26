import { date, dateTime } from '../../format.js';
import { Badge, Card } from '../../ui.jsx';

export function Meter({ rating }) {
  return (
    <span className={`meter ${rating && rating < 3 ? 'weak' : ''}`} title={rating ? `${rating}/4` : 'not started'}>
      {[1, 2, 3, 4].map((n) => <span key={n} className={rating >= n ? 'on' : ''} />)}
    </span>
  );
}

// Shared by the staff progress page and the parent's public link.
export default function ProgressView({ skills, nextFocus, balance, nextLesson, licence }) {
  return (
    <div className="grid grid-2">
      <Card title="Skills">
        {skills.map((s) => (
          <div key={s.name} className="skill-row">
            <span>{s.name} {(s.on_rto_test ?? s.onRtoTest) && <Badge tone="warn">RTO test</Badge>}</span>
            <Meter rating={s.rating} />
          </div>
        ))}
      </Card>
      <Card title="At a glance">
        {balance?.included > 0 && <p>Lessons: <strong>{balance.used}</strong> of {balance.included} used, {balance.booked} booked.</p>}
        <p><strong>Practise next:</strong> {nextFocus.map((f) => (typeof f === 'string' ? f : f.name)).join(', ')}</p>
        {nextLesson && <p>Next lesson: {dateTime(nextLesson.starts_at)} with {nextLesson.instructor_name} ({nextLesson.vehicle_code})</p>}
        {licence && (
          <p>
            Licence: <Badge tone="info">{licence.stage.replace(/_/g, ' ').toLowerCase()}</Badge>
            {licence.ll_valid_till && <> LL valid till {date(licence.ll_valid_till)}.</>}
            {licence.dl_eligible_on && <> Driving test from {date(licence.dl_eligible_on)}.</>}
            {licence.next_test_at && <> Test booked {dateTime(licence.next_test_at)}.</>}
          </p>
        )}
      </Card>
    </div>
  );
}

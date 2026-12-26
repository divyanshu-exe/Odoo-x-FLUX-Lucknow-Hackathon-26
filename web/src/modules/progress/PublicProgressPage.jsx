import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { date } from '../../format.js';
import { Badge, Loading, useAsync } from '../../ui.jsx';
import ProgressView from './ProgressView.jsx';

// What a parent sees from the SMS link: read-only, no login, no phone numbers.
export default function PublicProgressPage() {
  const { token } = useParams();
  const data = useAsync((signal) => api.get(`/public/progress/${token}`, undefined, { signal }), [token]);
  return (
    <div className="page">
      <Loading state={data}>
        {(p) => (
          <>
            <header className="token-hero">
              <div>
                <p className="muted small">FirstGear: learner progress</p>
                <h1>{p.firstName}</h1>
                <p className="muted">{p.course}</p>
              </div>
              <Badge tone="info">Link valid till {date(p.expiresAt)}</Badge>
            </header>
            <ProgressView skills={p.skills} nextFocus={p.nextFocus} balance={p.balance} nextLesson={p.nextLesson} licence={p.licence} />
          </>
        )}
      </Loading>
    </div>
  );
}

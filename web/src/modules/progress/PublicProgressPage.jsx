import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { date } from '../../format.js';
import { Loading, useAsync } from '../../ui.jsx';
import ProgressView from './ProgressView.jsx';

// What a parent sees from the SMS link: read-only, no login, no phone numbers.
export default function PublicProgressPage() {
  const { token } = useParams();
  const data = useAsync(() => api.get(`/public/progress/${token}`), [token]);
  return (
    <div className="page">
      <header className="page-head"><h1>FirstGear: learner progress</h1></header>
      <Loading state={data}>
        {(p) => (
          <>
            <p><strong>{p.firstName}</strong> · {p.course} <span className="muted small">(link valid till {date(p.expiresAt)})</span></p>
            <ProgressView skills={p.skills} nextFocus={p.nextFocus} balance={p.balance} nextLesson={p.nextLesson} licence={p.licence} />
          </>
        )}
      </Loading>
    </div>
  );
}

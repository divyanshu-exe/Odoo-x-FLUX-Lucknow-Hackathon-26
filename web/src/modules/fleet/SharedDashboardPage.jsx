import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Badge, Loading, useAsync } from '../../ui.jsx';
import DashboardView from './DashboardView.jsx';

export default function SharedDashboardPage() {
  const { token } = useParams();
  const data = useAsync((signal) => api.get(`/public/dashboard/${token}`, undefined, { signal }), [token]);
  return (
    <Loading state={data}>
      {(d) => (
        <div className="page">
          <header className="token-hero">
            <div>
              <p className="muted small">FirstGear: owner dashboard</p>
              <h1>{d.period.label}</h1>
            </div>
            <Badge tone="info">Shared read-only view</Badge>
          </header>
          <DashboardView data={d} />
        </div>
      )}
    </Loading>
  );
}

import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Loading, useAsync } from '../../ui.jsx';
import DashboardView from './DashboardView.jsx';

export default function SharedDashboardPage() {
  const { token } = useParams();
  const data = useAsync(() => api.get(`/public/dashboard/${token}`), [token]);
  return (
    <Loading state={data}>
      {(d) => (
        <div className="page">
          <header className="page-head"><h1>FirstGear: {d.period.label}</h1><span className="muted small">Shared read-only view</span></header>
          <DashboardView data={d} />
        </div>
      )}
    </Loading>
  );
}

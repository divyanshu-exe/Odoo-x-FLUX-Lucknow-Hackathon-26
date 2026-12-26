import { Link } from 'react-router-dom';
import { api } from './api.js';
import { modules } from './modules/registry.js';
import { Badge, Card, Loading, Page, useAsync } from './ui.jsx';

export default function Home() {
  const health = useAsync(() => api.get('/health'), []);
  return (
    <Page title="FirstGear Driving School" subtitle="From the first call to the day they drive away with a licence.">
      <Card className="hero-card">
        <div className="hero-row">
          <div>
            <h2>System status</h2>
            <p className="muted small">All active modules are auto-discovered and ready.</p>
          </div>
          <Loading state={health}>
            {(h) => (
              <div className="row">
                <Badge tone="info">API Online</Badge>
                {h.modules.length ? h.modules.map((m) => <Badge key={m} tone="success">{m}</Badge>) : <Badge tone="warn">none yet</Badge>}
              </div>
            )}
          </Loading>
        </div>
      </Card>
      <div className="grid grid-2">
        {modules.map((m) => (
          <Card key={m.id} title={m.title} className="home-module-card" actions={<Badge tone="neutral">{m.routes.filter((r) => r.nav !== false && !r.public).length} screens</Badge>}>
            <div className="home-links">
              {m.routes.filter((r) => r.nav !== false && !r.public).map((r) => (
                <Link key={r.path} to={r.path} className="home-link-item">
                  <span>{r.label}</span>
                  <span className="home-link-arrow">→</span>
                </Link>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </Page>
  );
}

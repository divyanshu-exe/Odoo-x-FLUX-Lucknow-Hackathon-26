import { Link } from 'react-router-dom';
import { api } from './api.js';
import { ROLE_LABEL, ROLE_TONE, useAuth } from './auth.jsx';
import { modules } from './modules/registry.js';
import { Badge, Card, Loading, Page, useAsync } from './ui.jsx';

export default function Home() {
  const { user, hasAnyPermission } = useAuth();
  const health = useAsync(() => api.get('/health'), []);

  const visibleModules = modules
    .map((m) => ({
      ...m,
      visibleRoutes: m.routes.filter((r) => r.nav !== false && !r.public && hasAnyPermission(r.permissions)),
    }))
    .filter((m) => m.visibleRoutes.length > 0);

  return (
    <Page title="FirstGear Driving School" subtitle="From the first call to the day they drive away with a licence.">
      <Card className="hero-card">
        <div className="hero-row">
          <div>
            <h2>Welcome, {user.fullName}</h2>
            <p className="muted small">
              Signed in as <Badge tone={ROLE_TONE[user.role] ?? 'neutral'}>{ROLE_LABEL[user.role] ?? user.role}</Badge>
              · {user.permissions.length} permission(s) active.
            </p>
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
        {visibleModules.map((m) => (
          <Card key={m.id} title={m.title} className="home-module-card" actions={<Badge tone="neutral">{m.visibleRoutes.length} screens</Badge>}>
            <div className="home-links">
              {m.visibleRoutes.map((r) => (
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

import { Link } from 'react-router-dom';
import { api } from './api.js';
import { modules } from './modules/registry.js';
import { Badge, Card, Loading, Page, useAsync } from './ui.jsx';

export default function Home() {
  const health = useAsync(() => api.get('/health'), []);
  return (
    <Page title="FirstGear Driving School" subtitle="From the first call to the day they drive away with a licence.">
      <Card title="System status">
        <Loading state={health}>
          {(h) => (
            <p>
              API is up. Server modules loaded:{' '}
              {h.modules.length ? h.modules.map((m) => <Badge key={m} tone="success">{m}</Badge>) : <Badge tone="warn">none yet</Badge>}
            </p>
          )}
        </Loading>
      </Card>
      <div className="grid grid-2">
        {modules.map((m) => (
          <Card key={m.id} title={m.title}>
            <ul className="link-list">
              {m.routes.filter((r) => r.nav !== false && !r.public).map((r) => (
                <li key={r.path}><Link to={r.path}>{r.label}</Link></li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </Page>
  );
}

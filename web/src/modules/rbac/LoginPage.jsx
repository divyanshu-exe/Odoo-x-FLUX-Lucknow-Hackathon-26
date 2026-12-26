import { useState } from 'react';
import { useAuth } from '../../auth.jsx';
import { Badge, Button, Card, ErrorBox, Field, useSubmit } from '../../ui.jsx';

const DEMO_ACCOUNTS = [
  { label: 'Owner', identifier: 'owner', password: 'owner123', tone: 'success', note: 'Full access + RBAC admin' },
  { label: 'Front desk staff', identifier: 'staff', password: 'staff123', tone: 'info', note: 'Enquiries, billing, booking, licence' },
  { label: 'Instructor (Sunita)', identifier: 'sunita', password: 'instructor123', tone: 'warn', note: 'Timetable, lesson ratings, vehicle checks' },
  { label: 'Learner (Aarav)', identifier: 'aarav', password: 'learner123', tone: 'neutral', note: 'Self-booking, own progress, mock tests' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const submit = useSubmit(async (idVal = identifier, pwVal = password) => {
    await login(idVal, pwVal);
  });

  function quickLogin(acc) {
    setIdentifier(acc.identifier);
    setPassword(acc.password);
    submit.submit(acc.identifier, acc.password);
  }

  return (
    <div className="login-shell">
      <div className="login-wrap">
        <div className="login-brand">
          <span className="brand-mark">L</span>
          <div>
            <h1>FirstGear Driving School</h1>
            <p className="muted small">Sign in to access your role workspace</p>
          </div>
        </div>

        <Card title="Sign in">
          <ErrorBox error={submit.error} />
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              submit.submit();
            }}
          >
            <Field label="Username, phone, or email" error={submit.fields.identifier}>
              <input
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. owner, staff, sunita, aarav"
                autoComplete="username"
                required
              />
            </Field>
            <Field label="Password" error={submit.fields.password}>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                autoComplete="current-password"
                required
              />
            </Field>
            <Button type="submit" busy={submit.busy}>Sign in</Button>
          </form>
        </Card>

        <Card title="Demo accounts (one-click role switch)">
          <div className="stack">
            {DEMO_ACCOUNTS.map((acc) => (
              <div key={acc.identifier} className="demo-account-row">
                <div>
                  <Badge tone={acc.tone}>{acc.label}</Badge>
                  <strong className="small">{acc.identifier}</strong>
                  <span className="muted small"> / {acc.password}</span>
                  <div className="muted small">{acc.note}</div>
                </div>
                <Button variant="secondary" small busy={submit.busy} onClick={() => quickLogin(acc)}>
                  Sign in
                </Button>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

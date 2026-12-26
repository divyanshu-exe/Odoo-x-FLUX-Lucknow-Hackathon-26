import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ROLE_HOME, useAuth } from '../../auth.jsx';
import { Badge, Button, Card, ErrorBox, Field, useSubmit } from '../../ui.jsx';

const ROLE_PORTALS = [
  {
    role: 'OWNER',
    label: 'Owner',
    tone: 'success',
    summary: 'Full access: owner analytics, fleet, traffic fines, RBAC & user administration.',
    placeholder: 'e.g. owner or 9822000000',
    demos: [{ label: 'Owner (Vikramaditya)', identifier: 'owner', password: 'owner123' }],
  },
  {
    role: 'STAFF',
    label: 'Front desk',
    tone: 'info',
    summary: 'Enquiries, enrolments, GST invoices, payments, timetable & licence cases.',
    placeholder: 'e.g. staff or 9822000001',
    demos: [{ label: 'Front desk (Kavita)', identifier: 'staff', password: 'staff123' }],
  },
  {
    role: 'INSTRUCTOR',
    label: 'Instructor',
    tone: 'warn',
    summary: 'Daily lesson ratings, timetable view, learner skill passports & vehicle checks.',
    placeholder: 'e.g. sunita or rahul',
    demos: [
      { label: 'Sunita Patil', identifier: 'sunita', password: 'instructor123' },
      { label: 'Rahul Deshmukh', identifier: 'rahul', password: 'instructor123' },
    ],
  },
  {
    role: 'LEARNER',
    label: 'Learner',
    tone: 'neutral',
    summary: 'Book & cancel your lessons, track skill progress & take LL mock tests.',
    placeholder: 'e.g. aarav or meera',
    demos: [
      { label: 'Aarav Kulkarni', identifier: 'aarav', password: 'learner123' },
      { label: 'Meera Iyer', identifier: 'meera', password: 'learner123' },
    ],
  },
];

export default function LoginPage() {
  const { login, activateLearner } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [role, setRole] = useState('OWNER');
  const [mode, setMode] = useState('login'); // 'login' | 'activate'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [act, setAct] = useState({ phone: '', dob: '', username: '', password: '' });

  const portal = ROLE_PORTALS.find((p) => p.role === role);

  function goToRoleHome(loggedInUser) {
    if (location.pathname === '/' || location.pathname === '/login') {
      navigate(ROLE_HOME[loggedInUser.role] ?? '/', { replace: true });
    }
  }

  const submitLogin = useSubmit(async (idVal = identifier, pwVal = password, expectedRole = role) => {
    const loggedInUser = await login(idVal, pwVal, expectedRole);
    goToRoleHome(loggedInUser);
  });

  const submitActivate = useSubmit(async () => {
    const loggedInUser = await activateLearner(act);
    goToRoleHome(loggedInUser);
  });

  function switchRole(nextRole) {
    setRole(nextRole);
    setMode('login');
    submitLogin.setError(null);
    submitActivate.setError(null);
  }

  function quickLogin(acc) {
    setIdentifier(acc.identifier);
    setPassword(acc.password);
    submitLogin.submit(acc.identifier, acc.password, role);
  }

  return (
    <div className="login-shell">
      <div className="login-wrap">
        <div className="login-brand">
          <span className="brand-mark">L</span>
          <div>
            <h1>FirstGear Driving School</h1>
            <p className="muted small">Choose your role portal to sign in</p>
          </div>
        </div>

        <div className="role-tabs" role="tablist" aria-label="Login role portals">
          {ROLE_PORTALS.map((p) => (
            <button
              key={p.role}
              type="button"
              role="tab"
              aria-selected={role === p.role}
              className={`role-tab ${role === p.role ? 'active' : ''}`}
              onClick={() => switchRole(p.role)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {mode === 'login' ? (
          <Card
            title={`${portal.label} sign in`}
            actions={<Badge tone={portal.tone}>{portal.role}</Badge>}
          >
            <p className="muted small" style={{ margin: 0 }}>{portal.summary}</p>
            <ErrorBox error={submitLogin.error} />
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                submitLogin.submit();
              }}
            >
              <Field label="Username, phone, or email" error={submitLogin.fields.identifier}>
                <input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={portal.placeholder}
                  autoComplete="username"
                  required
                />
              </Field>
              <Field label="Password" error={submitLogin.fields.password}>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  required
                />
              </Field>
              <Button type="submit" busy={submitLogin.busy}>
                Sign in as {portal.label}
              </Button>
            </form>

            {role === 'LEARNER' ? (
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="muted small">Enrolled at the front desk with no password yet?</span>
                <Button variant="ghost" small onClick={() => setMode('activate')}>
                  Activate learner login
                </Button>
              </div>
            ) : (
              <p className="muted small" style={{ margin: 0 }}>
                Staff and instructor accounts are issued by the school Owner in Users &amp; Access.
              </p>
            )}
          </Card>
        ) : (
          <Card
            title="Activate learner login"
            actions={<Button variant="ghost" small onClick={() => setMode('login')}>Back to sign in</Button>}
          >
            <p className="muted small" style={{ margin: 0 }}>
              Verify your registered mobile number and date of birth to set up your Learner portal username and password.
            </p>
            <ErrorBox error={submitActivate.error} />
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                submitActivate.submit();
              }}
            >
              <Field label="Registered mobile number" error={submitActivate.fields.phone}>
                <input
                  value={act.phone}
                  onChange={(e) => setAct({ ...act, phone: e.target.value })}
                  placeholder="10-digit mobile"
                  required
                />
              </Field>
              <Field label="Date of birth" error={submitActivate.fields.dob}>
                <input
                  type="date"
                  value={act.dob}
                  onChange={(e) => setAct({ ...act, dob: e.target.value })}
                  required
                />
              </Field>
              <Field label="Choose username" error={submitActivate.fields.username}>
                <input
                  value={act.username}
                  onChange={(e) => setAct({ ...act, username: e.target.value })}
                  placeholder="e.g. tanvi.kale"
                  required
                />
              </Field>
              <Field label="Choose password" error={submitActivate.fields.password}>
                <input
                  type="password"
                  value={act.password}
                  onChange={(e) => setAct({ ...act, password: e.target.value })}
                  placeholder="Minimum 6 characters"
                  required
                />
              </Field>
              <Button type="submit" busy={submitActivate.busy}>
                Activate &amp; sign in
              </Button>
            </form>
          </Card>
        )}

        <Card title={`Demo ${portal.label.toLowerCase()} account${portal.demos.length > 1 ? 's' : ''}`}>
          <div className="stack">
            {portal.demos.map((acc) => (
              <div key={acc.identifier} className="demo-account-row">
                <div>
                  <Badge tone={portal.tone}>{portal.label}</Badge>
                  <strong className="small">{acc.label}</strong>
                  <div className="muted small">
                    <code>{acc.identifier}</code> / <code>{acc.password}</code>
                  </div>
                </div>
                <Button variant="secondary" small busy={submitLogin.busy} onClick={() => quickLogin(acc)}>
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

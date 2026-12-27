import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import Icon from '../../icons.jsx';
import { Alert, Badge, BrandMark, Button, ErrorBox, Field, PasswordInput, useSubmit } from '../../ui.jsx';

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

// Students sign in on the website; owners, front desk and instructors use the
// staff sign-in. Both send the chosen role to the API (expectedRole), which
// refuses an account of another role.
const AUDIENCES = {
  student: {
    theme: 'theme-student',
    roles: ['LEARNER'],
    portal: 'Student portal',
    heading: 'Student sign in',
    intro: 'Use the username, phone number or email you registered with.',
    switchText: 'Instructor, front desk or owner?',
    switchCta: 'Staff sign in',
    switchPath: '/staff/login',
  },
  staff: {
    theme: 'theme-console',
    roles: ['OWNER', 'STAFF', 'INSTRUCTOR'],
    portal: 'Staff portal',
    heading: 'Staff sign in',
    intro: 'Choose your role, then sign in with the account the owner issued to you.',
    switchText: 'Learning to drive with us?',
    switchCta: 'Student sign in',
    switchPath: '/login',
  },
};

// Addresses that only show a sign-in form; after signing in they go to "/", the
// home page of the role's own portal (see App.jsx).
const SIGN_IN_PATHS = ['/', '/login', '/staff', '/staff/login'];

export default function LoginPage({ audience = 'student', onSwitchAudience, notice }) {
  const config = AUDIENCES[audience] ?? AUDIENCES.student;
  const portals = ROLE_PORTALS.filter((p) => config.roles.includes(p.role));
  const { login, activateLearner } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [role, setRole] = useState(portals[0].role);
  const [mode, setMode] = useState(() => (audience === 'student' && searchParams.has('activate') ? 'activate' : 'login')); // 'login' | 'activate'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [act, setAct] = useState({ phone: '', dob: '', username: '', password: '' });

  const portal = portals.find((p) => p.role === role) ?? portals[0];

  function goToRoleHome() {
    if (SIGN_IN_PATHS.includes(location.pathname)) {
      navigate('/', { replace: true });
    }
  }

  const submitLogin = useSubmit(async (idVal = identifier, pwVal = password, expectedRole = role) => {
    await login(idVal, pwVal, expectedRole);
    goToRoleHome();
  });

  const submitActivate = useSubmit(async () => {
    await activateLearner(act);
    goToRoleHome();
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

  const switchLink = onSwitchAudience ? (
    <button type="button" className="auth-link" onClick={onSwitchAudience}>
      {config.switchCta} <Icon name="arrowRight" size={16} />
    </button>
  ) : (
    <Link className="auth-link" to={config.switchPath}>
      {config.switchCta} <Icon name="arrowRight" size={16} />
    </Link>
  );

  // Laid out like Odoo's own sign-in page: the logo, one plain card, nothing else.
  return (
    <div className={`auth auth-${audience} ${config.theme}`}>
      <header className="auth-top">
        <Link to="/" className="auth-back">
          <Icon name="arrowLeft" size={16} /> Back to website
        </Link>
      </header>

      <main className="auth-main" id="main">
        <div className="auth-panel">
          <div className="auth-brand">
            <BrandMark size="lg" />
            <div>
              <strong>FirstGear</strong>
              <span>{config.portal} · Driving School, Pune</span>
            </div>
          </div>

          {mode === 'login' ? (
            <section className="auth-card" aria-labelledby="auth-heading">
              <header className="auth-card-head">
                <h1 id="auth-heading">{config.heading}</h1>
                <p className="muted small">{config.intro}</p>
              </header>
              {notice && <Alert tone="info">{notice}</Alert>}

              {portals.length > 1 && (
                <div className="role-tabs" role="tablist" aria-label="Sign in as">
                  {portals.map((p) => (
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
              )}
              <p className="auth-summary small">
                <Badge tone={portal.tone}>{portal.label}</Badge>
                {portal.summary}
              </p>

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
                  <PasswordInput
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    autoComplete="current-password"
                    required
                  />
                </Field>
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                  >
                    Forgot password?
                  </button>
                </div>
                <Button type="submit" className="btn-lg btn-block" busy={submitLogin.busy}>
                  Sign in as {portal.label}
                </Button>
              </form>

              {role === 'LEARNER' ? (
                <div className="auth-activate">
                  <span className="muted small">Enrolled at the front desk with no password yet?</span>
                  <Button variant="secondary" small onClick={() => setMode('activate')}>
                    Activate learner login
                  </Button>
                </div>
              ) : (
                <p className="muted small">Staff and instructor accounts are issued by the school owner in Users &amp; Access.</p>
              )}
            </section>
          ) : (
            <section className="auth-card" aria-labelledby="activate-heading">
              <header className="auth-card-head">
                <Button variant="ghost" small onClick={() => setMode('login')}>
                  <Icon name="arrowLeft" size={16} /> Back to sign in
                </Button>
                <h1 id="activate-heading">Activate learner login</h1>
                <p className="muted small">
                  Confirm the mobile number and date of birth the front desk saved, then choose your username and password.
                </p>
              </header>
              <ErrorBox error={submitActivate.error} />
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitActivate.submit();
                }}
              >
                <div className="form-grid">
                  <Field label="Registered mobile number" error={submitActivate.fields.phone}>
                    <input
                      value={act.phone}
                      onChange={(e) => setAct((a) => ({ ...a, phone: e.target.value }))}
                      placeholder="10-digit mobile"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                    />
                  </Field>
                  <Field label="Date of birth" error={submitActivate.fields.dob}>
                    <input
                      type="date"
                      value={act.dob}
                      onChange={(e) => setAct((a) => ({ ...a, dob: e.target.value }))}
                      required
                    />
                  </Field>
                </div>
                <Field label="Choose username" error={submitActivate.fields.username}>
                  <input
                    value={act.username}
                    onChange={(e) => setAct((a) => ({ ...a, username: e.target.value }))}
                    placeholder="e.g. tanvi.kale"
                    autoComplete="username"
                    required
                  />
                </Field>
                <Field label="Choose password" error={submitActivate.fields.password}>
                  <PasswordInput
                    value={act.password}
                    onChange={(e) => setAct((a) => ({ ...a, password: e.target.value }))}
                    placeholder="Minimum 6 characters"
                    autoComplete="new-password"
                    required
                  />
                </Field>
                <Button type="submit" className="btn-lg btn-block" busy={submitActivate.busy}>
                  Activate &amp; sign in
                </Button>
              </form>
            </section>
          )}

          {mode === 'login' && (
            <section className="auth-demo" aria-label="Demo accounts">
              <p className="auth-demo-title">
                Demo {portal.label.toLowerCase()} account{portal.demos.length > 1 ? 's' : ''}
              </p>
              {portal.demos.map((acc) => (
                <div key={acc.identifier} className="demo-account-row">
                  <div>
                    <strong className="small">{acc.label}</strong>
                    <div className="muted small">
                      <code>{acc.identifier}</code> / <code>{acc.password}</code>
                    </div>
                  </div>
                  <Button variant="ghost" small busy={submitLogin.busy} onClick={() => quickLogin(acc)}>
                    Sign in
                  </Button>
                </div>
              ))}
            </section>
          )}

          <p className="auth-switch">
            <span className="muted">{config.switchText}</span> {switchLink}
          </p>
        </div>
      </main>
    </div>
  );
}

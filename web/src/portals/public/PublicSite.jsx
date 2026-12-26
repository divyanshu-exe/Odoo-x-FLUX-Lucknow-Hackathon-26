import { Suspense, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, matchPath, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../icons.jsx';
import LoginPage from '../../modules/rbac/LoginPage.jsx';
import { routes } from '../../modules/registry.js';
import { ErrorBoundary, Spinner } from '../../ui.jsx';
import { Brand, NotFound } from '../shared.jsx';
import LandingPage from './LandingPage.jsx';
import './public.css';

// What a signed-out visitor sees: the school's website for (future) students,
// the student sign-in at /login and the staff sign-in at /staff/login.

const appPaths = [...routes.filter((r) => !r.public).map((r) => r.path), '/fees'];
// Pages a learner bookmarks; any other signed-in page asks for a staff sign-in first.
const STUDENT_PATHS = ['/book', '/progress', '/practice', '/fees'];

export default function PublicSite() {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <Routes>
      <Route path="/" element={<SiteLayout><LandingPage /></SiteLayout>} />
      <Route path="/login" element={<LoginPage audience="student" onSwitchAudience={() => navigate('/staff/login')} />} />
      <Route path="/staff" element={<Navigate to="/staff/login" replace />} />
      <Route path="/staff/login" element={<LoginPage audience="staff" onSwitchAudience={() => navigate('/login')} />} />
      <Route path="*" element={<SignInGate key={location.pathname} />} />
    </Routes>
  );
}

// A signed-in page opened while signed out (bookmark, expired session): sign
// in right here, and the page opens afterwards at the same address.
function SignInGate() {
  const { pathname } = useLocation();
  const [audience, setAudience] = useState(() => (STUDENT_PATHS.some((p) => matchPath(p, pathname)) ? 'student' : 'staff'));
  if (!appPaths.some((p) => matchPath(p, pathname))) {
    return (
      <SiteLayout>
        <div className="lp-section">
          <NotFound homeLabel="Back to the website" />
        </div>
      </SiteLayout>
    );
  }
  return (
    <LoginPage
      key={audience}
      audience={audience}
      notice="Please sign in to open this page."
      onSwitchAudience={() => setAudience((a) => (a === 'student' ? 'staff' : 'student'))}
    />
  );
}

const SITE_LINKS = [
  { href: '/#features', label: 'Student app' },
  { href: '/#courses', label: 'Courses' },
  { href: '/#journey', label: 'How it works' },
  { href: '/#faq', label: 'FAQ' },
];

function SiteLayout({ children }) {
  const [open, setOpen] = useState(false);
  const { pathname, hash } = useLocation();
  useEffect(() => setOpen(false), [pathname, hash]);
  // Smooth scrolling to the sections, only while the website is on screen.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('site-smooth');
    return () => root.classList.remove('site-smooth');
  }, []);

  return (
    <div className="site theme-public">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="site-header">
        <div className="site-header-inner">
          <Brand tag="Driving School · Pune" />
          <nav className={`site-nav${open ? ' open' : ''}`} aria-label="Website">
            {SITE_LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)}>{l.label}</a>
            ))}
            <Link to="/staff/login" className="site-nav-staff">Staff login</Link>
          </nav>
          <div className="site-actions">
            <Link to="/staff/login" className="site-staff-link">Staff login</Link>
            <Link to="/login" className="btn btn-primary">Student login</Link>
            <button
              type="button"
              className="site-menu-toggle"
              aria-expanded={open}
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpen((o) => !o)}
            >
              <Icon name={open ? 'close' : 'menu'} size={22} />
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="site-main">{children}</main>
      <SiteFooter />
    </div>
  );
}

function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <Brand tag="Driving School · Pune" />
          <p>From the first nervous phone call to the day you drive away with a licence.</p>
        </div>
        <div>
          <h3>Learn</h3>
          <ul>
            {SITE_LINKS.map((l) => (
              <li key={l.href}><a href={l.href}>{l.label}</a></li>
            ))}
          </ul>
        </div>
        <div>
          <h3>Sign in</h3>
          <ul>
            <li><Link to="/login">Student login</Link></li>
            <li><Link to="/login?activate=1">Activate student account</Link></li>
            <li><Link to="/staff/login">Staff &amp; instructor login</Link></li>
          </ul>
        </div>
        <div>
          <h3>Visit us</h3>
          <ul className="site-footer-facts">
            <li><Icon name="mapPin" size={16} /> Pune, Maharashtra</li>
            <li><Icon name="clock" size={16} /> Lessons from 6 AM to 8 PM</li>
            <li><Icon name="car" size={16} /> Dual-control cars and scooters</li>
          </ul>
        </div>
      </div>
      <p className="site-footer-legal">© {new Date().getFullYear()} FirstGear Driving School · All times in IST</p>
    </footer>
  );
}

// Read-only pages opened from a link (parent progress, shared owner dashboard).
export function TokenPageLayout({ routes: tokenRoutes }) {
  const location = useLocation();
  return (
    <div className="token-page theme-public">
      <header className="token-header no-print">
        <div className="token-header-inner">
          <Brand tag="Driving School · Pune" />
          <span className="badge badge-info"><Icon name="lock" size={14} /> Read-only link</span>
        </div>
      </header>
      <main className="token-main" id="main">
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<Spinner />}>
            <Routes>
              {tokenRoutes.map((r) => (
                <Route key={r.path} path={r.path} element={r.element} />
              ))}
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="token-footer no-print">
        © {new Date().getFullYear()} FirstGear Driving School, Pune · All times in IST
      </footer>
    </div>
  );
}

import { Suspense, useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, matchPath, useLocation } from 'react-router-dom';
import { ROLE_HOME, ROLE_LABEL, ROLE_TONE, RequirePermission, useAuth } from './auth.jsx';
import Home from './Home.jsx';
import LoginPage from './modules/rbac/LoginPage.jsx';
import { modules, routes } from './modules/registry.js';
import { Badge, Button, ErrorBoundary } from './ui.jsx';

// The route table never changes at run time, so it is split once, not per render.
const publicRoutes = routes.filter((r) => r.public);
const staffRoutes = routes.filter((r) => !r.public);
const pageLoading = <p className="muted">Loading…</p>;

export default function App() {
  const location = useLocation();
  const { user, loading, logout, hasAnyPermission } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [location.pathname]);

  // Public pages (parent progress link, shared dashboard) render without login or staff menu.
  if (publicRoutes.some((r) => matchPath(r.path, location.pathname))) {
    return (
      <main className="public-page">
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={pageLoading}>
            <Routes>
              {publicRoutes.map((r) => <Route key={r.path} path={r.path} element={r.element} />)}
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
    );
  }

  if (loading) {
    return (
      <div className="login-shell">
        <p className="muted">Restoring your session…</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const visibleModules = modules
    .map((m) => ({
      ...m,
      visibleRoutes: m.routes.filter((r) => r.nav !== false && !r.public && hasAnyPermission(r.permissions)),
    }))
    .filter((m) => m.visibleRoutes.length > 0);

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <span className="brand-mark">L</span>
          <span>FirstGear</span>
        </NavLink>
        <div className="topbar-right">
          <span className="topbar-pill">Pune Driving School · IST</span>
          <div className="topbar-user">
            <NavLink to="/account" className="topbar-account-link small">
              {user.fullName}
            </NavLink>
            <Badge tone={ROLE_TONE[user.role] ?? 'neutral'}>{ROLE_LABEL[user.role] ?? user.role}</Badge>
            <Button variant="ghost" small className="topbar-logout" onClick={logout}>
              Sign out
            </Button>
          </div>
          <button type="button" className="menu-toggle" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
            Menu
          </button>
        </div>
      </header>
      <nav className={`sidebar ${menuOpen ? 'open' : ''}`}>
        {visibleModules.map((m) => (
          <div key={m.id} className="nav-group">
            <span className="nav-title">{m.title}</span>
            {m.visibleRoutes.map((r) => (
              <NavLink key={r.path} to={r.path} className="nav-link">
                {r.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="main-area">
        <main className="content">
          <ErrorBoundary resetKey={location.pathname}>
            <Suspense fallback={pageLoading}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/login" element={<Navigate to={ROLE_HOME[user.role] ?? '/'} replace />} />
                {staffRoutes.map((r) => (
                  <Route
                    key={r.path}
                    path={r.path}
                    element={<RequirePermission permissions={r.permissions}>{r.element}</RequirePermission>}
                  />
                ))}
                <Route path="*" element={<p className="muted">Page not found.</p>} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
        <footer className="app-footer no-print">
          <div className="footer-brand">
            <span className="brand-mark footer-mark">L</span>
            <div>
              <strong>FirstGear Driving School</strong>
              <span className="muted small"> · Pune · Signed in as {ROLE_LABEL[user.role] ?? user.role}</span>
            </div>
          </div>
          <div className="footer-links small">
            <NavLink to="/">Overview</NavLink>
            {visibleModules.map((m) => {
              const firstRoute = m.visibleRoutes[0];
              return firstRoute ? (
                <NavLink key={m.id} to={firstRoute.path}>
                  {m.title}
                </NavLink>
              ) : null;
            })}
          </div>
          <div className="footer-meta muted small">
            © {new Date().getFullYear()} FirstGear · All times in IST
          </div>
        </footer>
      </div>
    </div>
  );
}

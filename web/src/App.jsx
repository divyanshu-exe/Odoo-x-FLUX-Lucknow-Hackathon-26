import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, matchPath, useLocation } from 'react-router-dom';
import Home from './Home.jsx';
import { modules, routes } from './modules/registry.js';

export default function App() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [location.pathname]);

  // Public pages (parent progress link, shared dashboard) render without the staff menu.
  const publicRoute = routes.find((r) => r.public && matchPath(r.path, location.pathname));
  if (publicRoute) {
    return (
      <main className="public-page">
        <Routes>
          {routes.filter((r) => r.public).map((r) => <Route key={r.path} path={r.path} element={r.element} />)}
        </Routes>
      </main>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <span className="brand-mark">L</span>
          <span>FirstGear</span>
        </NavLink>
        <div className="topbar-right">
          <span className="topbar-pill">Pune Driving School · IST</span>
          <button type="button" className="menu-toggle" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
            Menu
          </button>
        </div>
      </header>
      <nav className={`sidebar ${menuOpen ? 'open' : ''}`}>
        {modules.map((m) => (
          <div key={m.id} className="nav-group">
            <span className="nav-title">{m.title}</span>
            {m.routes.filter((r) => r.nav !== false && !r.public).map((r) => (
              <NavLink key={r.path} to={r.path} className="nav-link">
                {r.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="main-area">
        <main className="content">
          <Routes>
            <Route path="/" element={<Home />} />
            {routes.filter((r) => !r.public).map((r) => <Route key={r.path} path={r.path} element={r.element} />)}
            <Route path="*" element={<p className="muted">Page not found.</p>} />
          </Routes>
        </main>
        <footer className="app-footer no-print">
          <div className="footer-brand">
            <span className="brand-mark footer-mark">L</span>
            <div>
              <strong>FirstGear Driving School</strong>
              <span className="muted small"> · Pune · From first call to driving licence</span>
            </div>
          </div>
          <div className="footer-links small">
            <NavLink to="/">Overview</NavLink>
            {modules.map((m) => {
              const firstRoute = m.routes.find((r) => r.nav !== false && !r.public);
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

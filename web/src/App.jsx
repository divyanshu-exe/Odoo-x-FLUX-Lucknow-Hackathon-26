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
          <span className="brand-mark">L</span> FirstGear
        </NavLink>
        <button type="button" className="menu-toggle" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
          Menu
        </button>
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
      <main className="content">
        <Routes>
          <Route path="/" element={<Home />} />
          {routes.filter((r) => !r.public).map((r) => <Route key={r.path} path={r.path} element={r.element} />)}
          <Route path="*" element={<p className="muted">Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}

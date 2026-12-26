import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ROLE_LABEL, useAuth } from '../auth.jsx';
import { hourIST } from '../format.js';
import Icon from '../icons.jsx';
import { BrandMark } from '../ui.jsx';

// Pieces every portal shares: logo, loading screen, 404, names, account menu.

export function Brand({ to = '/', tag, className = '' }) {
  return (
    <Link to={to} className={`brand ${className}`.trim()}>
      <BrandMark />
      <span className="brand-text">
        <strong>FirstGear</strong>
        {tag && <small>{tag}</small>}
      </span>
    </Link>
  );
}

export function Splash({ text = 'Loading…' }) {
  return (
    <div className="splash" role="status">
      <BrandMark size="lg" />
      <p className="loading-line">
        <span className="spinner" aria-hidden="true" />
        {text}
      </p>
    </div>
  );
}

export function NotFound({ homeLabel = 'Back to home' }) {
  return (
    <div className="state-box">
      <span className="state-icon"><Icon name="route" size={28} /></span>
      <h1>Page not found</h1>
      <p className="muted">This page does not exist or has moved.</p>
      <Link className="btn btn-primary" to="/">{homeLabel}</Link>
    </div>
  );
}

// "Vikramaditya Deshpande (Owner)" -> "Vikramaditya Deshpande"
export const cleanName = (name) => (name ?? '').replace(/\s*\([^)]*\)/g, '').trim();

export const firstName = (name) => cleanName(name).split(/\s+/)[0] ?? '';

export function initials(name) {
  const parts = cleanName(name).split(/\s+/).filter(Boolean);
  const text = (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '');
  return text.toUpperCase() || '?';
}

export function greeting() {
  const h = hourIST();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

// Re-renders every `ms` so "up next" and countdowns stay current.
export function useNow(ms = 60_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

// Signs out, then opens `to`: the website for learners, the staff sign-in
// screen for staff (front-desk computers are shared).
export function useSignOut(to = '/') {
  const { logout } = useAuth();
  const navigate = useNavigate();
  return async () => {
    await logout();
    navigate(to, { replace: true });
  };
}

// Avatar button with the account menu: who is signed in, extra pages this
// role may open (from the portal's nav), My account and Sign out.
export function UserMenu({ extraSections = [], signOutTo = '/', dark = false }) {
  const { user } = useAuth();
  const signOut = useSignOut(signOutTo);
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={`user-menu${dark ? ' user-menu-dark' : ''}`} ref={ref}>
      <button
        type="button"
        className="user-menu-button"
        aria-expanded={open}
        aria-controls="user-menu-panel"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="avatar" aria-hidden="true">{initials(user.fullName)}</span>
        <span className="user-menu-name">{firstName(user.fullName)}</span>
        <Icon name="chevronDown" size={16} />
      </button>
      {open && (
        <div className="user-menu-panel" id="user-menu-panel">
          <div className="user-menu-head">
            <span className="avatar avatar-lg" aria-hidden="true">{initials(user.fullName)}</span>
            <div>
              <strong>{cleanName(user.fullName)}</strong>
              <span className="muted small">{ROLE_LABEL[user.role] ?? user.role} · @{user.username}</span>
            </div>
          </div>
          {extraSections.map((s) => (
            <div key={s.title ?? 'more'}>
              <p className="user-menu-title">{s.title ?? 'More'}</p>
              {s.items.map((item) => (
                <NavLink key={item.to} to={item.to} className="user-menu-item">
                  <Icon name={item.icon} size={18} />
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
          <NavLink to="/account" className="user-menu-item">
            <Icon name="user" size={18} />
            My account
          </NavLink>
          <button type="button" className="user-menu-item is-danger" onClick={signOut}>
            <Icon name="logout" size={18} />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

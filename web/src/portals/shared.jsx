import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ROLE_LABEL, useAuth } from '../auth.jsx';
import { hourIST } from '../format.js';
import Icon from '../icons.jsx';
import { BrandMark } from '../ui.jsx';

// Pieces every portal shares: logo, loading screen, 404, names, account menu.

export { useNow } from '../clock.js';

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

// Like Odoo's placeholder avatars: initials on a colour picked from the name,
// so the same person always gets the same colour. Dark enough for white text.
const AVATAR_COLORS = ['#714b67', '#017e84', '#5c5b80', '#2f6f8f', '#a14e58', '#3d7a4b', '#8a6a1f', '#6b4f8f'];

export function avatarColor(name) {
  const key = cleanName(name);
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function Avatar({ name, src, size }) {
  if (src) {
    return (
      <img
        src={src}
        alt={cleanName(name)}
        className={`avatar avatar-img${size ? ` avatar-${size}` : ''}`}
      />
    );
  }
  return (
    <span className={`avatar${size ? ` avatar-${size}` : ''}`} style={{ background: avatarColor(name) }} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function greeting() {
  const h = hourIST();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

// Closes a popup (menu, dropdown, drawer) on Escape or on a press outside
// `ref`. Listens only while the popup is open. close(reason) gets 'escape' or
// 'outside': after Escape, the popup should give keyboard focus back to the
// button that opened it.
export function useDismiss(ref, open, close) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (!ref.current?.contains(e.target)) latest.current('outside');
    };
    const onKey = (e) => {
      if (e.key === 'Escape') latest.current('escape');
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [ref, open]);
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
// onBar: the button sits on a coloured navbar (console, instructor app).
export function UserMenu({ extraSections = [], signOutTo = '/', onBar = false }) {
  const { user } = useAuth();
  const signOut = useSignOut(signOutTo);
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const button = useRef(null);

  useEffect(() => setOpen(false), [location.pathname]);
  useDismiss(ref, open, (reason) => {
    setOpen(false);
    if (reason === 'escape') button.current?.focus();
  });

  return (
    <div className={`user-menu${onBar ? ' user-menu-on-bar' : ''}`} ref={ref}>
      <button
        ref={button}
        type="button"
        className="user-menu-button"
        aria-expanded={open}
        aria-controls="user-menu-panel"
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
        <span className="user-menu-name">{firstName(user.fullName)}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open && (
        <div className="user-menu-panel" id="user-menu-panel">
          <div className="user-menu-head">
            <Avatar name={user.fullName} src={user.avatarUrl} size="lg" />
            <div>
              <strong>{cleanName(user.fullName)}</strong>
              <span className="muted small">{ROLE_LABEL[user.role] ?? user.role} · @{user.username}</span>
            </div>
          </div>
          {extraSections.map((s) => (
            <div key={s.title ?? 'more'} className="user-menu-group">
              <p className="user-menu-title">{s.title ?? 'More'}</p>
              {s.items.map((item) => (
                <NavLink key={item.to} to={item.to} className="user-menu-item" onPointerEnter={item.preload} onFocus={item.preload}>
                  <Icon name={item.icon} size={18} />
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
          <div className="user-menu-group">
            <NavLink to="/account" className="user-menu-item">
              <Icon name="user" size={18} />
              My account
            </NavLink>
            <button type="button" className="user-menu-item is-danger" onClick={signOut}>
              <Icon name="logout" size={18} />
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ROLE_LABEL, useAuth } from '../../auth.jsx';
import { todayIST, weekdayDate } from '../../format.js';
import Icon from '../../icons.jsx';
import { PortalRoutes, findRoute, usePortalNav } from '../routing.jsx';
import { Brand, UserMenu } from '../shared.jsx';
import ConsoleHome from './ConsoleHome.jsx';
import './console.css';

// The back office for the owner and the front desk. Every section only shows
// the pages the signed-in role may open, so the front desk sees the same
// console without the owner's finance, fines and user administration.
const NAV = [
  {
    items: [
      { to: '/', label: 'Overview', icon: 'grid', end: true },
      { to: '/dashboard', label: 'Business dashboard', icon: 'chart' },
    ],
  },
  {
    title: 'Front desk',
    items: [
      { to: '/enquiries', icon: 'phone' },
      { to: '/enrol', icon: 'userPlus' },
      { to: '/learners', icon: 'users' },
      { to: '/dues', icon: 'wallet' },
    ],
  },
  {
    title: 'Schedule',
    items: [
      { to: '/timetable', label: 'Timetable', icon: 'calendar' },
      { to: '/book', icon: 'calendarPlus' },
    ],
  },
  {
    title: 'Learning',
    items: [
      { to: '/instructor', icon: 'star' },
      { to: '/progress', icon: 'trend' },
      { to: '/practice', icon: 'quiz' },
      { to: '/licence', icon: 'idCard' },
    ],
  },
  {
    title: 'Fleet',
    items: [
      { to: '/fleet', label: 'Vehicles', icon: 'car' },
      { to: '/fines', icon: 'ticket' },
    ],
  },
  {
    title: 'Communication',
    items: [{ to: '/messages', icon: 'message' }],
  },
  {
    title: 'Administration',
    items: [{ to: '/access', icon: 'shield' }],
  },
];

export default function ConsolePortal() {
  const { user } = useAuth();
  const location = useLocation();
  const { sections, extraSections } = usePortalNav(NAV);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [location.pathname]);

  const isOwner = user.role === 'OWNER';
  const consoleName = isOwner ? 'Owner console' : 'Front desk';
  const route = location.pathname === '/' ? null : findRoute(location.pathname);
  const crumbs = (
    location.pathname === '/'
      ? ['Overview']
      : route
        ? [route.moduleTitle, route.label]
        : location.pathname === '/account'
          ? ['My account']
          : ['Page not found']
  ).filter((c, i, all) => c && c !== consoleName && all.indexOf(c) === i);

  return (
    <div className={`cp theme-console ${open ? 'is-open' : ''}`}>
      <a href="#main" className="skip-link">Skip to content</a>
      <aside className="cp-sidebar no-print" aria-label="Console navigation">
        <div className="cp-sidebar-head">
          <Brand tag={consoleName} />
          <button type="button" className="cp-close" aria-label="Close menu" onClick={() => setOpen(false)}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <nav className="cp-nav">
          {[...sections, ...extraSections].map((s, i) => (
            <div key={s.title ?? `section-${i}`} className="cp-nav-group">
              {s.title && <p className="cp-nav-title">{s.title}</p>}
              {s.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end}>
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="cp-sidebar-foot">
          <span className="cp-role-dot" aria-hidden="true" />
          <div>
            <strong>{ROLE_LABEL[user.role] ?? user.role}</strong>
            <span>FirstGear · Pune · IST</span>
          </div>
        </div>
      </aside>
      <button type="button" className="cp-backdrop no-print" aria-label="Close menu" tabIndex={-1} onClick={() => setOpen(false)} />

      <div className="cp-body">
        <header className="cp-topbar no-print">
          <button type="button" className="cp-menu" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}>
            <Icon name="menu" size={22} />
          </button>
          <nav className="cp-crumbs" aria-label="Breadcrumb">
            <span>{consoleName}</span>
            {crumbs.map((c, i) => (
              <span key={i}>
                <Icon name="chevronRight" size={14} />
                {c}
              </span>
            ))}
          </nav>
          <div className="cp-topbar-right">
            <span className="cp-date"><Icon name="calendar" size={16} /> {weekdayDate(todayIST())}</span>
            <UserMenu signOutTo="/staff/login" />
          </div>
        </header>
        <main id="main" className="cp-main">
          <PortalRoutes home={<ConsoleHome />} />
        </main>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ROLE_LABEL, useAuth } from '../../auth.jsx';
import { todayIST, weekdayDate } from '../../format.js';
import Icon from '../../icons.jsx';
import { BrandMark } from '../../ui.jsx';
import { PortalRoutes, isCurrent, useIdlePrefetch, usePortalNav } from '../routing.jsx';
import { UserMenu, useDismiss } from '../shared.jsx';
import ConsoleHome from './ConsoleHome.jsx';
import './console.css';

// The back office for the owner and the front desk, laid out like Odoo: a
// plum navbar with one menu per area, then the page. Every menu only lists the
// pages the signed-in role may open, so the front desk sees the same console
// without the owner's finance, fines and user administration.
const NAV = [
  {
    items: [
      { to: '/', label: 'Overview', icon: 'grid', end: true },
      { to: '/dashboard', label: 'Business dashboard', short: 'Dashboard', icon: 'chart' },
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

// Created once: the routes are only rebuilt when the role's pages change.
const HOME = <ConsoleHome />;

export default function ConsolePortal() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { sections, extraSections, items } = usePortalNav(NAV);
  const all = useMemo(() => [...sections, ...extraSections], [sections, extraSections]);
  const [drawer, setDrawer] = useState(false);
  const burger = useRef(null);
  useEffect(() => setDrawer(false), [pathname]);
  useIdlePrefetch(items);
  // Closed with Escape or its close button: keyboard focus goes back to the burger.
  const closeDrawer = useCallback((reason) => {
    setDrawer(false);
    if (reason !== 'outside') burger.current?.focus();
  }, []);

  const consoleName = user.role === 'OWNER' ? 'Owner console' : 'Front desk';

  return (
    <div className={`cp theme-console${drawer ? ' has-drawer' : ''}`}>
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="cp-navbar no-print">
        <button type="button" className="cp-burger" ref={burger} aria-label="Open menu" aria-expanded={drawer} onClick={() => setDrawer(true)}>
          <Icon name="menu" size={22} />
        </button>
        <Link to="/" className="cp-brand" title={consoleName}>
          <BrandMark size="sm" />
          <span>FirstGear</span>
        </Link>
        <MenuBar sections={all} pathname={pathname} />
        <div className="cp-navbar-right">
          <span className="cp-date"><Icon name="calendar" size={16} /> {weekdayDate(todayIST())}</span>
          <UserMenu signOutTo="/staff/login" onBar />
        </div>
      </header>

      <Drawer open={drawer} onClose={closeDrawer} sections={all} title={consoleName} role={ROLE_LABEL[user.role] ?? user.role} />

      <main id="main" className="cp-main">
        <PortalRoutes home={HOME} />
      </main>
    </div>
  );
}

// The navbar's menus. A section with one page is a plain link; a section with
// several opens a dropdown. Like a desktop menu bar: once one is open, moving
// the pointer to another opens that one instead.
function MenuBar({ sections, pathname }) {
  const [openIndex, setOpenIndex] = useState(null);
  const ref = useRef(null);
  useEffect(() => setOpenIndex(null), [pathname]);
  useDismiss(ref, openIndex != null, (reason) => {
    // After Escape, keyboard focus goes back to the menu that was open.
    if (reason === 'escape') ref.current?.querySelector('.cp-dd.is-open > button')?.focus();
    setOpenIndex(null);
  });

  return (
    <nav className="cp-menus" aria-label="Console" ref={ref}>
      {sections.flatMap((s, i) => {
        if (!s.title || s.items.length === 1) {
          return s.items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className="cp-menu-link" onPointerEnter={item.preload} onFocus={item.preload}>
              {item.short ?? item.label}
            </NavLink>
          ));
        }
        const open = openIndex === i;
        const active = s.items.some((item) => isCurrent(item, pathname));
        return [
          <div key={s.title} className={`cp-dd${open ? ' is-open' : ''}`}>
            <button
              type="button"
              className={`cp-menu-link${active ? ' active' : ''}`}
              aria-expanded={open}
              aria-controls={`cp-dd-${i}`}
              onClick={() => setOpenIndex(open ? null : i)}
              onPointerEnter={() => {
                if (openIndex != null && !open) setOpenIndex(i);
                for (const item of s.items) item.preload?.();
              }}
            >
              {s.title}
              <Icon name="chevronDown" size={14} />
            </button>
            {open && (
              <div className="cp-dd-panel" id={`cp-dd-${i}`}>
                {s.items.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setOpenIndex(null)}>
                    <Icon name={item.icon} size={18} />
                    {item.label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>,
        ];
      })}
    </nav>
  );
}

// The same menus as one list, for screens too narrow for the menu bar.
function Drawer({ open, onClose, sections, title, role }) {
  const panel = useRef(null);
  const closeButton = useRef(null);
  useDismiss(panel, open, onClose);
  useEffect(() => {
    if (open) closeButton.current?.focus();
  }, [open]);

  return (
    <>
      <div className="cp-backdrop" aria-hidden="true" />
      <aside className="cp-drawer no-print" aria-label="Console menu" ref={panel} aria-hidden={!open}>
        <div className="cp-drawer-head">
          <span className="cp-brand">
            <BrandMark size="sm" />
            <span>FirstGear</span>
          </span>
          <button type="button" className="cp-drawer-close" aria-label="Close menu" onClick={() => onClose('button')} ref={closeButton}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <nav className="cp-drawer-nav">
          {sections.map((s, i) => (
            <div key={s.title ?? `section-${i}`} className="cp-drawer-group">
              {s.title && <p className="cp-drawer-title">{s.title}</p>}
              {s.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} onFocus={item.preload}>
                  <Icon name={item.icon} size={18} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <p className="cp-drawer-foot">
          <strong>{title}</strong>
          <span>{role} · Pune · IST</span>
        </p>
      </aside>
    </>
  );
}

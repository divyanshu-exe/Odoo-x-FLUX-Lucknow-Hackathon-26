import { useMemo } from 'react';
import { NavLink } from 'react-router-dom';
import Icon from '../../icons.jsx';
import { lazyPage } from '../../ui.jsx';
import { PortalRoutes, useIdlePrefetch, usePortalNav } from '../routing.jsx';
import { Brand, UserMenu } from '../shared.jsx';
import StudentHome from './StudentHome.jsx';
import './student.css';

const FeesPage = lazyPage(() => import('./FeesPage.jsx'));
const InvoicePage = lazyPage(() => import('../../modules/enrolment/InvoicePage.jsx'));

// The learner's own app, like Odoo's customer portal: a plain white header,
// phone-first pages, only what a learner needs.
const NAV = [
  {
    items: [
      { to: '/', label: 'Home', icon: 'home', end: true },
      { to: '/book', label: 'Book a lesson', short: 'Book', icon: 'calendarPlus' },
      { to: '/progress', label: 'My progress', short: 'Progress', icon: 'trend' },
      { to: '/practice', label: 'Practice test', short: 'Practice', icon: 'quiz' },
      { to: '/fees', label: 'Fees', icon: 'wallet', preload: FeesPage.preload },
    ],
  },
];

// A learner may open their own invoices (the API refuses anyone else's), so the
// student portal shows the invoice page without the staff billing permission.
const STUDENT_ROUTES = [
  { path: '/fees', element: <FeesPage /> },
  { path: '/invoices/:id', element: <InvoicePage /> },
];

// Created once: the routes are only rebuilt when the role's pages change.
const HOME = <StudentHome />;

export default function StudentPortal() {
  const { sections, extraSections } = usePortalNav(NAV);
  const main = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  useIdlePrefetch(main);

  return (
    <div className="sp theme-student">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="sp-header no-print">
        <div className="sp-header-inner">
          <Brand tag="Student" />
          <nav className="sp-nav" aria-label="Main">
            {main.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} onPointerEnter={item.preload} onFocus={item.preload}>
                <Icon name={item.icon} size={18} />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <UserMenu extraSections={extraSections} signOutTo="/" />
        </div>
      </header>

      <main id="main" className="sp-main">
        <PortalRoutes home={HOME} extraRoutes={STUDENT_ROUTES} />
      </main>

      <footer className="sp-footer no-print">
        <span>FirstGear Driving School · Pune</span>
        <span>Questions about lessons or fees? Ask at the front desk.</span>
      </footer>

      <nav className="tabbar no-print" aria-label="Main" style={{ '--tabs': Math.min(main.length, 5) }}>
        {main.slice(0, 5).map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end} onTouchStart={item.preload}>
            <Icon name={item.icon} size={22} />
            {item.short ?? item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

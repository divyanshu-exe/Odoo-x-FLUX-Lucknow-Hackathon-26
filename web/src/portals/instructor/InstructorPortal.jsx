import { NavLink } from 'react-router-dom';
import { todayIST, weekdayDate } from '../../format.js';
import Icon from '../../icons.jsx';
import { PortalRoutes, usePortalNav } from '../routing.jsx';
import { Brand, UserMenu } from '../shared.jsx';
import InstructorHome from './InstructorHome.jsx';
import './instructor.css';

// The instructor's working day, made for a phone in a car: big buttons,
// high contrast, the day's lessons first.
const NAV = [
  {
    items: [
      { to: '/', label: 'Today', icon: 'home', end: true },
      { to: '/instructor', label: 'Rate lessons', short: 'Rate', icon: 'star' },
      { to: '/timetable', label: 'Timetable', icon: 'calendar' },
      { to: '/progress', label: 'Learners', icon: 'trend' },
      { to: '/fleet', label: 'Vehicles', icon: 'car' },
    ],
  },
];

export default function InstructorPortal() {
  const { sections, extraSections } = usePortalNav(NAV);
  const items = sections.flatMap((s) => s.items);

  return (
    <div className="ip theme-instructor">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="ip-header no-print">
        <div className="ip-header-inner">
          <Brand tag="Instructor" />
          <nav className="ip-nav" aria-label="Main">
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end}>
                <Icon name={item.icon} size={18} />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <span className="ip-today">
            <Icon name="calendar" size={16} /> {weekdayDate(todayIST())}
          </span>
          <UserMenu extraSections={extraSections} signOutTo="/staff/login" dark />
        </div>
      </header>

      <main id="main" className="ip-main">
        <PortalRoutes home={<InstructorHome />} />
      </main>

      <nav className="tabbar ip-tabbar no-print" aria-label="Main" style={{ '--tabs': Math.min(items.length, 5) }}>
        {items.slice(0, 5).map((item) => (
          <NavLink key={item.to} to={item.to} end={item.end}>
            <Icon name={item.icon} size={22} />
            {item.short ?? item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

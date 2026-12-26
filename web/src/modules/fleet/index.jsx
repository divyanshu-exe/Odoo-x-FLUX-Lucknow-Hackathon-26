import { lazyPage } from '../../ui.jsx';

// Pages load on first visit (code splitting), not with the app shell.
const DashboardPage = lazyPage(() => import('./DashboardPage.jsx'));
const FinesPage = lazyPage(() => import('./FinesPage.jsx'));
const FleetPage = lazyPage(() => import('./FleetPage.jsx'));
const MessagesPage = lazyPage(() => import('./MessagesPage.jsx'));
const SharedDashboardPage = lazyPage(() => import('./SharedDashboardPage.jsx'));

export default {
  id: 'fleet',
  order: 40,
  title: 'Fleet and owner',
  routes: [
    { path: '/fleet', label: 'Fleet', element: <FleetPage />, permissions: ['fleet:read'] },
    { path: '/fines', label: 'Traffic fines', element: <FinesPage />, permissions: ['fines:manage'] },
    { path: '/messages', label: 'Messages', element: <MessagesPage />, permissions: ['messages:manage'] },
    { path: '/dashboard', label: 'Owner dashboard', element: <DashboardPage />, permissions: ['dashboard:view'] },
    { path: '/share/:token', label: 'Shared dashboard', element: <SharedDashboardPage />, public: true },
  ],
};

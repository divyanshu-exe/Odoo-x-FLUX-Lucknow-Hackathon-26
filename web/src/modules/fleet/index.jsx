import { lazy } from 'react';

// Pages load on first visit (code splitting), not with the app shell.
const DashboardPage = lazy(() => import('./DashboardPage.jsx'));
const FinesPage = lazy(() => import('./FinesPage.jsx'));
const FleetPage = lazy(() => import('./FleetPage.jsx'));
const MessagesPage = lazy(() => import('./MessagesPage.jsx'));
const SharedDashboardPage = lazy(() => import('./SharedDashboardPage.jsx'));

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

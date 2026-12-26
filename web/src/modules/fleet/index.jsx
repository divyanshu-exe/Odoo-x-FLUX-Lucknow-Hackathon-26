import DashboardPage from './DashboardPage.jsx';
import FinesPage from './FinesPage.jsx';
import FleetPage from './FleetPage.jsx';
import MessagesPage from './MessagesPage.jsx';
import SharedDashboardPage from './SharedDashboardPage.jsx';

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

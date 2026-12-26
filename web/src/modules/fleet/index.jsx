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
    { path: '/fleet', label: 'Fleet', element: <FleetPage /> },
    { path: '/fines', label: 'Traffic fines', element: <FinesPage /> },
    { path: '/messages', label: 'Messages', element: <MessagesPage /> },
    { path: '/dashboard', label: 'Owner dashboard', element: <DashboardPage /> },
    { path: '/share/:token', label: 'Shared dashboard', element: <SharedDashboardPage />, public: true },
  ],
};

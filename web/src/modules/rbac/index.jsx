import { lazyPage } from '../../ui.jsx';

// Loaded on first visit (code splitting), like every other page.
const AccessPage = lazyPage(() => import('./AccessPage.jsx'));
const AccountPage = lazyPage(() => import('./AccountPage.jsx'));

export default {
  id: 'rbac',
  order: 50,
  title: 'Administration',
  routes: [
    { path: '/access', label: 'Users & Access', element: <AccessPage />, permissions: ['rbac:manage'] },
    { path: '/account', label: 'My account', element: <AccountPage />, nav: false },
  ],
};

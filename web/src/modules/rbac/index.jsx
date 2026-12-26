import { lazy } from 'react';

// Loaded on first visit (code splitting), like every other page.
const AccessPage = lazy(() => import('./AccessPage.jsx'));
const AccountPage = lazy(() => import('./AccountPage.jsx'));

export default {
  id: 'rbac',
  order: 50,
  title: 'Administration',
  routes: [
    { path: '/access', label: 'Users & Access', element: <AccessPage />, permissions: ['rbac:manage'] },
    { path: '/account', label: 'My account', element: <AccountPage />, nav: false },
  ],
};

import AccessPage from './AccessPage.jsx';

export default {
  id: 'rbac',
  order: 50,
  title: 'Administration',
  routes: [
    { path: '/access', label: 'Users & Access', element: <AccessPage />, permissions: ['rbac:manage'] },
  ],
};

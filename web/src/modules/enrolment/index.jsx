import { lazy } from 'react';

// Pages load on first visit (code splitting), not with the app shell.
const DuesPage = lazy(() => import('./DuesPage.jsx'));
const EnquiriesPage = lazy(() => import('./EnquiriesPage.jsx'));
const EnrolPage = lazy(() => import('./EnrolPage.jsx'));
const InvoicePage = lazy(() => import('./InvoicePage.jsx'));
const LearnersPage = lazy(() => import('./LearnersPage.jsx'));

export default {
  id: 'enrolment',
  order: 20,
  title: 'Front desk',
  routes: [
    { path: '/enquiries', label: 'Enquiries', element: <EnquiriesPage />, permissions: ['enrolment:write'] },
    { path: '/enrol', label: 'Enrol', element: <EnrolPage />, permissions: ['enrolment:write'] },
    { path: '/enrol/:enquiryId', label: 'Enrol', element: <EnrolPage />, nav: false, permissions: ['enrolment:write'] },
    { path: '/learners', label: 'Learners', element: <LearnersPage />, permissions: ['enrolment:read'] },
    { path: '/dues', label: 'Dues', element: <DuesPage />, permissions: ['billing:read'] },
    { path: '/invoices/:id', label: 'Invoice', element: <InvoicePage />, nav: false, permissions: ['billing:read'] },
  ],
};

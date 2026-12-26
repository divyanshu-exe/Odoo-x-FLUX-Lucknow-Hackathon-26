import { lazyPage } from '../../ui.jsx';

// Pages load on first visit (code splitting), not with the app shell.
const DuesPage = lazyPage(() => import('./DuesPage.jsx'));
const EnquiriesPage = lazyPage(() => import('./EnquiriesPage.jsx'));
const EnrolPage = lazyPage(() => import('./EnrolPage.jsx'));
const InvoicePage = lazyPage(() => import('./InvoicePage.jsx'));
const LearnersPage = lazyPage(() => import('./LearnersPage.jsx'));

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

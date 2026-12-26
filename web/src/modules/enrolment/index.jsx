import DuesPage from './DuesPage.jsx';
import EnquiriesPage from './EnquiriesPage.jsx';
import EnrolPage from './EnrolPage.jsx';
import InvoicePage from './InvoicePage.jsx';
import LearnersPage from './LearnersPage.jsx';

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

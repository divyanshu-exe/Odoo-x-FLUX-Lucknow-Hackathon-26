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
    { path: '/enquiries', label: 'Enquiries', element: <EnquiriesPage /> },
    { path: '/enrol', label: 'Enrol', element: <EnrolPage /> },
    { path: '/enrol/:enquiryId', label: 'Enrol', element: <EnrolPage />, nav: false },
    { path: '/learners', label: 'Learners', element: <LearnersPage /> },
    { path: '/dues', label: 'Dues', element: <DuesPage /> },
    { path: '/invoices/:id', label: 'Invoice', element: <InvoicePage />, nav: false },
  ],
};

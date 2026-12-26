import { lazyPage } from '../../ui.jsx';

// Pages load on first visit (code splitting), not with the app shell. Their
// styles (scheduling.css) travel with them, so the website never downloads them.
const BookLessonPage = lazyPage(() => import('./BookLessonPage.jsx'));
const TimetablePage = lazyPage(() => import('./TimetablePage.jsx'));

export default {
  id: 'scheduling',
  order: 10,
  title: 'Timetable',
  routes: [
    { path: '/timetable', label: 'Timetable board', element: <TimetablePage />, permissions: ['scheduling:manage', 'fleet:read'] },
    { path: '/book', label: 'Book a lesson', element: <BookLessonPage />, permissions: ['scheduling:book'] },
  ],
};

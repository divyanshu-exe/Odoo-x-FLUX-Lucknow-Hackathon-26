import { lazy } from 'react';
import './scheduling.css';

// Pages load on first visit (code splitting), not with the app shell.
const BookLessonPage = lazy(() => import('./BookLessonPage.jsx'));
const TimetablePage = lazy(() => import('./TimetablePage.jsx'));

export default {
  id: 'scheduling',
  order: 10,
  title: 'Timetable',
  routes: [
    { path: '/timetable', label: 'Timetable board', element: <TimetablePage />, permissions: ['scheduling:manage', 'fleet:read'] },
    { path: '/book', label: 'Book a lesson', element: <BookLessonPage />, permissions: ['scheduling:book'] },
  ],
};

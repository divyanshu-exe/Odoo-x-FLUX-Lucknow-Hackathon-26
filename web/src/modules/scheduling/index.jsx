import BookLessonPage from './BookLessonPage.jsx';
import TimetablePage from './TimetablePage.jsx';
import './scheduling.css';

export default {
  id: 'scheduling',
  order: 10,
  title: 'Timetable',
  routes: [
    { path: '/timetable', label: 'Timetable board', element: <TimetablePage />, permissions: ['scheduling:manage', 'fleet:read'] },
    { path: '/book', label: 'Book a lesson', element: <BookLessonPage />, permissions: ['scheduling:book'] },
  ],
};

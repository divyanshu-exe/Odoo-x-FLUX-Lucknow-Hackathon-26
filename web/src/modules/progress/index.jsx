import LicencePage from './LicencePage.jsx';
import MockTestPage from './MockTestPage.jsx';
import ProgressPage from './ProgressPage.jsx';
import PublicProgressPage from './PublicProgressPage.jsx';
import RateLessonPage from './RateLessonPage.jsx';
import './progress.css';

export default {
  id: 'progress',
  order: 30,
  title: 'Learning',
  routes: [
    { path: '/instructor', label: 'After the lesson', element: <RateLessonPage /> },
    { path: '/progress', label: 'Learner progress', element: <ProgressPage /> },
    { path: '/practice', label: 'LL practice test', element: <MockTestPage /> },
    { path: '/licence', label: 'Licence timeline', element: <LicencePage /> },
    { path: '/p/:token', label: 'Parent view', element: <PublicProgressPage />, public: true },
  ],
};

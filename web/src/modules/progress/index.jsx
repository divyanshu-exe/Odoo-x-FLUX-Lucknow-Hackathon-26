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
    { path: '/instructor', label: 'After the lesson', element: <RateLessonPage />, permissions: ['progress:rate'] },
    { path: '/progress', label: 'Learner progress', element: <ProgressPage />, permissions: ['progress:read'] },
    { path: '/practice', label: 'LL practice test', element: <MockTestPage />, permissions: ['progress:practice'] },
    { path: '/licence', label: 'Licence timeline', element: <LicencePage />, permissions: ['licence:read'] },
    { path: '/p/:token', label: 'Parent view', element: <PublicProgressPage />, public: true },
  ],
};

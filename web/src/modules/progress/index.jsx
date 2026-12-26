import { lazy } from 'react';
import './progress.css';

// Pages load on first visit (code splitting), not with the app shell.
const LicencePage = lazy(() => import('./LicencePage.jsx'));
const MockTestPage = lazy(() => import('./MockTestPage.jsx'));
const ProgressPage = lazy(() => import('./ProgressPage.jsx'));
const PublicProgressPage = lazy(() => import('./PublicProgressPage.jsx'));
const RateLessonPage = lazy(() => import('./RateLessonPage.jsx'));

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

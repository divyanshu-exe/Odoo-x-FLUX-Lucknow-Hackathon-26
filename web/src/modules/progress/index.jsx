import { lazyPage } from '../../ui.jsx';

// Pages load on first visit (code splitting), not with the app shell. Their
// styles (progress.css) travel with them, so the website never downloads them.
const LicencePage = lazyPage(() => import('./LicencePage.jsx'));
const MockTestPage = lazyPage(() => import('./MockTestPage.jsx'));
const ProgressPage = lazyPage(() => import('./ProgressPage.jsx'));
const PublicProgressPage = lazyPage(() => import('./PublicProgressPage.jsx'));
const RateLessonPage = lazyPage(() => import('./RateLessonPage.jsx'));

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

import { Suspense, lazy } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { routes } from './modules/registry.js';
import { Splash } from './portals/shared.jsx';
import { ErrorBoundary } from './ui.jsx';

// Four front ends on one set of pages and one API:
// - the public website for students and visitors (signed out),
// - the student portal (LEARNER),
// - the instructor app (INSTRUCTOR),
// - the management console (OWNER and front desk STAFF).
// Each is its own chunk, so a learner's phone never downloads the console.
const PublicSite = lazy(() => import('./portals/public/PublicSite.jsx'));
const TokenPageLayout = lazy(() => import('./portals/public/PublicSite.jsx').then((m) => ({ default: m.TokenPageLayout })));
const StudentPortal = lazy(() => import('./portals/student/StudentPortal.jsx'));
const InstructorPortal = lazy(() => import('./portals/instructor/InstructorPortal.jsx'));
const ConsolePortal = lazy(() => import('./portals/console/ConsolePortal.jsx'));

const PORTAL_BY_ROLE = {
  LEARNER: StudentPortal,
  INSTRUCTOR: InstructorPortal,
  OWNER: ConsolePortal,
  STAFF: ConsolePortal,
};

// Read-only pages opened from a link (parent progress, shared dashboard): no login.
const tokenRoutes = routes.filter((r) => r.public);

export default function App() {
  const location = useLocation();
  const { user, loading } = useAuth();

  let content;
  if (tokenRoutes.some((r) => matchPath(r.path, location.pathname))) {
    content = <TokenPageLayout routes={tokenRoutes} />;
  } else if (loading) {
    return <Splash text="Restoring your session…" />;
  } else if (!user) {
    content = <PublicSite />;
  } else {
    const Portal = PORTAL_BY_ROLE[user.role] ?? ConsolePortal;
    content = <Portal />;
  }

  return (
    <ErrorBoundary resetKey={user?.role ?? 'signed-out'}>
      <Suspense fallback={<Splash />}>{content}</Suspense>
    </ErrorBoundary>
  );
}

import { Suspense, useMemo } from 'react';
import { Navigate, Route, Routes, matchPath, useLocation } from 'react-router-dom';
import { RequirePermission, useAuth } from '../auth.jsx';
import { modules, routes } from '../modules/registry.js';
import { ErrorBoundary, Spinner } from '../ui.jsx';
import { NotFound } from './shared.jsx';

// The three portals (student, instructor, console) share the pages that the
// modules register. Each portal only decides how they are laid out and which
// of them appear in its navigation. Permissions still come from the user's
// role, exactly as before, so a page the owner grants a role in Users & Access
// shows up for that role without code changes.

// Signed-in pages of every module. Token pages (parent link, shared dashboard) are public.
export const appRoutes = routes.filter((r) => !r.public);
const routeByPath = new Map(appRoutes.map((r) => [r.path, r]));
const moduleTitle = new Map(modules.map((m) => [m.id, m.title]));

// Sign-in addresses have no page once signed in: they open the portal home.
const SIGN_IN_PATHS = ['/login', '/staff', '/staff/login'];

// sections: [{ title?, items: [{ to, label?, short?, icon, end? }] }]
// Items that point at a module page are kept only if the user may open it.
// Any other page the user may open is added at the end, grouped by module,
// so nothing the role is allowed to see is ever unreachable.
export function usePortalNav(sections) {
  const { hasAnyPermission } = useAuth();
  return useMemo(() => {
    const listed = new Set(sections.flatMap((s) => s.items.map((i) => i.to)));
    const resolved = sections
      .map((s) => ({
        ...s,
        items: s.items
          .filter((item) => {
            const route = routeByPath.get(item.to);
            return !route || hasAnyPermission(route.permissions);
          })
          .map((item) => ({ ...item, label: item.label ?? routeByPath.get(item.to)?.label ?? item.to })),
      }))
      .filter((s) => s.items.length > 0);

    const extra = new Map();
    for (const r of appRoutes) {
      if (r.nav === false || listed.has(r.path) || !hasAnyPermission(r.permissions)) continue;
      const title = moduleTitle.get(r.module) ?? 'More';
      if (!extra.has(title)) extra.set(title, []);
      extra.get(title).push({ to: r.path, label: r.label, icon: 'chevronRight' });
    }
    const extraSections = [...extra].map(([title, items]) => ({ title, items, extra: true }));
    return { sections: resolved, extraSections };
  }, [sections, hasAnyPermission]);
}

// The module route the URL shows (for the console's breadcrumb).
export function findRoute(pathname) {
  const route = appRoutes.find((r) => matchPath(r.path, pathname));
  return route ? { ...route, moduleTitle: moduleTitle.get(route.module) } : null;
}

// home: the portal's own start page at "/".
// extraRoutes: portal-only pages, or a portal's own version of a module path.
export function PortalRoutes({ home, extraRoutes = [] }) {
  const location = useLocation();
  const own = new Set(extraRoutes.map((r) => r.path));
  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/" element={home} />
          {SIGN_IN_PATHS.map((p) => (
            <Route key={p} path={p} element={<Navigate to="/" replace />} />
          ))}
          {extraRoutes.map((r) => (
            <Route key={r.path} path={r.path} element={r.element} />
          ))}
          {appRoutes
            .filter((r) => !own.has(r.path))
            .map((r) => (
              <Route
                key={r.path}
                path={r.path}
                element={<RequirePermission permissions={r.permissions}>{r.element}</RequirePermission>}
              />
            ))}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

import { Suspense, useEffect, useMemo } from 'react';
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

// sections: [{ title?, items: [{ to, label?, short?, icon, end?, preload? }] }]
// Items that point at a module page are kept only if the user may open it.
// Any other page the user may open is added at the end, grouped by module,
// so nothing the role is allowed to see is ever unreachable.
// Every item gets the page's preload() (see lazyPage in ui.jsx) when it has one.
// items: every entry of sections and extraSections in one list.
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
          .map((item) => {
            const route = routeByPath.get(item.to);
            return { ...item, label: item.label ?? route?.label ?? item.to, preload: item.preload ?? route?.preload };
          }),
      }))
      .filter((s) => s.items.length > 0);

    const extra = new Map();
    for (const r of appRoutes) {
      if (r.nav === false || listed.has(r.path) || !hasAnyPermission(r.permissions)) continue;
      const title = moduleTitle.get(r.module) ?? 'More';
      if (!extra.has(title)) extra.set(title, []);
      extra.get(title).push({ to: r.path, label: r.label, icon: 'chevronRight', preload: r.preload });
    }
    const extraSections = [...extra].map(([title, items]) => ({ title, items, extra: true }));
    const items = [...resolved, ...extraSections].flatMap((s) => s.items);
    return { sections: resolved, extraSections, items };
  }, [sections, hasAnyPermission]);
}

// Is the menu entry `item` the page at `pathname`? Same rule as NavLink.
export const isCurrent = (item, pathname) => Boolean(matchPath({ path: item.to, end: Boolean(item.end) }, pathname));

// The module route the URL shows.
export function findRoute(pathname) {
  const route = appRoutes.find((r) => matchPath(r.path, pathname));
  return route ? { ...route, moduleTitle: moduleTitle.get(route.module) } : null;
}

// Downloads the code of the pages in a portal's menu while the browser has
// nothing else to do, one page at a time, so the first click on any of them
// opens at once. Skipped when the phone asks to save data or is on 2G.
export function useIdlePrefetch(items) {
  useEffect(() => {
    const connection = navigator.connection;
    if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? '')) return undefined;
    const queue = [...new Set(items.map((i) => i.preload).filter(Boolean))];
    const whenIdle = window.requestIdleCallback ?? ((cb) => setTimeout(cb, 200));
    const cancelIdle = window.cancelIdleCallback ?? clearTimeout;
    let handle = null;
    let stopped = false;
    const next = () => {
      if (stopped || !queue.length) return;
      handle = whenIdle(() => queue.shift()().finally(next), { timeout: 4000 });
    };
    // Let the portal's own first requests go out before anything else.
    const start = setTimeout(next, 2000);
    return () => {
      stopped = true;
      clearTimeout(start);
      if (handle != null) cancelIdle(handle);
    };
  }, [items]);
}

// home: the portal's own start page at "/".
// extraRoutes: portal-only pages, or a portal's own version of a module path.
export function PortalRoutes({ home, extraRoutes = [] }) {
  const location = useLocation();
  const children = useMemo(() => {
    const own = new Set(extraRoutes.map((r) => r.path));
    return [
      <Route key="/" path="/" element={home} />,
      ...SIGN_IN_PATHS.map((p) => <Route key={p} path={p} element={<Navigate to="/" replace />} />),
      ...extraRoutes.map((r) => <Route key={r.path} path={r.path} element={r.element} />),
      ...appRoutes
        .filter((r) => !own.has(r.path))
        .map((r) => (
          <Route
            key={r.path}
            path={r.path}
            element={<RequirePermission permissions={r.permissions}>{r.element}</RequirePermission>}
          />
        )),
      <Route key="*" path="*" element={<NotFound />} />,
    ];
  }, [home, extraRoutes]);

  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<Spinner />}>
        <Routes>{children}</Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

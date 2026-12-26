// Every web/src/modules/<name>/index.jsx is picked up automatically (Vite glob import).
// Each exports { id, order, title, routes: [{ path, label, element, nav?, public? }] },
// so team members add pages without touching the shared app shell.
const found = import.meta.glob('./*/index.jsx', { eager: true });

export const modules = Object.values(found)
  .map((m) => m.default)
  .filter(Boolean)
  .sort((a, b) => a.order - b.order);

export const routes = modules.flatMap((m) => m.routes.map((r) => ({ ...r, module: m.id })));

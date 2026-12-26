import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { errorHandler } from './errors.js';
import { attachUser } from './modules/rbac/middleware.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// Every folder in src/modules that has a routes.js is loaded automatically.
// Each team member adds their own folder and never edits this file,
// which keeps our Git merges conflict-free.
export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', attachUser);

  const loaded = [];
  const jobs = [];
  const modulesDir = path.join(here, 'modules');
  for (const name of fs.readdirSync(modulesDir).sort()) {
    const routesFile = path.join(modulesDir, name, 'routes.js');
    if (!fs.existsSync(routesFile)) continue;
    const mod = await import(pathToFileURL(routesFile).href);
    app.use('/api', mod.default);
    if (Array.isArray(mod.jobs)) jobs.push(...mod.jobs);
    loaded.push(name);
  }

  app.get('/api/health', (req, res) => res.json({ ok: true, modules: loaded }));
  app.use('/api', (req, res) => res.status(404).json({ error: `No API route for ${req.method} ${req.originalUrl}` }));

  // After `npm run build` in web/, the API also serves the React app.
  // Vite gives every file in /assets a content hash in its name, so browsers may
  // cache them for a year; a missing asset is a 404, not index.html. index.html
  // itself is always revalidated, so a new build is picked up straight away.
  const webDist = path.join(here, '..', '..', 'web', 'dist');
  if (fs.existsSync(webDist)) {
    app.use('/assets', express.static(path.join(webDist, 'assets'), { immutable: true, maxAge: '1y' }), (req, res) => res.sendStatus(404));
    app.use(express.static(webDist, { index: false }));
    app.use((req, res, next) =>
      req.method === 'GET' ? res.sendFile('index.html', { root: webDist, headers: { 'Cache-Control': 'no-cache' } }) : next()
    );
  }

  app.use(errorHandler);
  return { app, jobs, loaded };
}

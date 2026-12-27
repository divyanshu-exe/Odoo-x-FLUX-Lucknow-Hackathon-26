import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { errorHandler } from './errors.js';
import { securityHeaders, trustProxySetting } from './headers.js';
import { attachUser } from './modules/rbac/middleware.js';

const here = path.dirname(fileURLToPath(import.meta.url));


export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxySetting(process.env.TRUST_PROXY));
  app.use(securityHeaders);
  // Request bodies are small, except the enrolment form with its signature picture.
  // A low limit elsewhere caps what one request can make the validator chew through.
  app.use('/api/enrolments', express.json({ limit: '1mb' }));
  app.use(express.json({ limit: '64kb' }));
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

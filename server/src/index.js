import 'dotenv/config';
import { createApp } from './app.js';
import { pool } from './db.js';
import { startJobs } from './jobs.js';

const { app, jobs, loaded } = await createApp();
const port = Number(process.env.PORT ?? 4000);

const server = app.listen(port, () => {
  console.log(`FirstGear API on http://localhost:${port}  (modules: ${loaded.join(', ') || 'none yet'})`);
});

// Set DISABLE_JOBS=1 to switch the background jobs off (useful while testing).
const stopJobs = process.env.DISABLE_JOBS ? () => {} : startJobs(jobs);

// Graceful shutdown: stop the jobs, let in-flight requests finish, close the pool.
function shutdown(signal) {
  console.log(`${signal} received, shutting down.`);
  stopJobs();
  setTimeout(() => process.exit(1), 10_000).unref(); // do not hang on a stuck connection
  server.close(() => pool.end().finally(() => process.exit(0)));
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

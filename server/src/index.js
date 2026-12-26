import 'dotenv/config';
import { createApp } from './app.js';
import { pool } from './db.js';
import { startJobs } from './jobs.js';

const { app, jobs, loaded } = await createApp();
const port = Number(process.env.PORT ?? 4000);

const server = app.listen(port, () => {
  console.log(`FirstGear API on http://localhost:${port}  (modules: ${loaded.join(', ') || 'none yet'})`);
});


const stopJobs = process.env.DISABLE_JOBS ? () => {} : startJobs(jobs);

function shutdown(signal) {
  console.log(`${signal} received, shutting down.`);
  stopJobs();
  setTimeout(() => process.exit(1), 10_000).unref(); // do not hang on a stuck connection
  server.close(() => pool.end().finally(() => process.exit(0)));
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

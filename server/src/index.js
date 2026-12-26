import 'dotenv/config';
import { createApp } from './app.js';

const { app, jobs, loaded } = await createApp();
const port = Number(process.env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`FirstGear API on http://localhost:${port}  (modules: ${loaded.join(', ') || 'none yet'})`);
});

// Background jobs exported by modules as { name, everyMinutes, run }.
// Set DISABLE_JOBS=1 to switch them off (useful while testing).
if (!process.env.DISABLE_JOBS) {
  for (const job of jobs) {
    const run = () => job.run().catch((err) => console.error(`[job ${job.name}]`, err.message));
    setTimeout(run, 2_000);
    setInterval(run, job.everyMinutes * 60_000);
  }
}

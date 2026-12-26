// Runs the background jobs that modules export as { name, everyMinutes, run, enabled? }.
// - A job whose enabled() returns false (e.g. no SMS gateway configured) is not
//   scheduled at all, instead of waking up every minute to do nothing.
// - A job never overlaps itself: if a run is still going when the next one is
//   due (a slow SMS gateway, say), that tick is skipped. Two overlapping SMS
//   runs would otherwise pick up the same queued messages and send them twice.
// - First runs are staggered so the jobs do not all hit the database at start-up.
// Returns a function that stops every job.
export function startJobs(jobs, { firstRunAfterMs = 2_000, staggerMs = 750, log = console } = {}) {
  const timeouts = [];
  const intervals = [];
  jobs
    .filter((job) => !job.enabled || job.enabled())
    .forEach((job, i) => {
      let running = false;
      const run = async () => {
        if (running) return;
        running = true;
        try {
          await job.run();
        } catch (err) {
          log.error(`[job ${job.name}]`, err.message);
        } finally {
          running = false;
        }
      };
      timeouts.push(setTimeout(run, firstRunAfterMs + i * staggerMs));
      intervals.push(setInterval(run, job.everyMinutes * 60_000));
    });
  return () => {
    timeouts.forEach(clearTimeout);
    intervals.forEach(clearInterval);
  };
}

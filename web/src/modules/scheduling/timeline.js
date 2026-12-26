// Position helpers for the 6 AM - 8 PM day grid.
export const DAY_START_HOUR = 6;
export const DAY_MINUTES = 14 * 60;

export function minutesSinceSix(value) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const hour = Number(parts.find((p) => p.type === 'hour').value);
  const minute = Number(parts.find((p) => p.type === 'minute').value);
  return (hour - DAY_START_HOUR) * 60 + minute;
}

// left/width in % for a block from `start` to `end` on the given day
export function place(start, end, dayStart, dayEnd) {
  const s = new Date(start) < new Date(dayStart) ? 0 : minutesSinceSix(start);
  const e = !end || new Date(end) > new Date(dayEnd) ? DAY_MINUTES : minutesSinceSix(end);
  const from = Math.max(0, Math.min(DAY_MINUTES, s));
  const to = Math.max(from, Math.min(DAY_MINUTES, e));
  return { left: `${(from / DAY_MINUTES) * 100}%`, width: `${((to - from) / DAY_MINUTES) * 100}%` };
}

export const HOURS = Array.from({ length: 14 }, (_, i) => DAY_START_HOUR + i);

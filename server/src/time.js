// All timestamps are stored as timestamptz (UTC). These helpers present and
// compute them in Indian Standard Time, which has no daylight saving: it is
// UTC+5:30 all year, so calendar maths can be plain arithmetic.
export const TZ = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60_000;

// Intl formatters are expensive to build, so each one is created once and reused.
const timeFormat = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short' });

// Moment -> its calendar day in India, as 'YYYY-MM-DD'
const istDay = (ms) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);

export function todayIST() {
  return istDay(Date.now());
}

// Hour of the day (0-23) in India
export function hourIST(date = new Date()) {
  return new Date(date.getTime() + IST_OFFSET_MS).getUTCHours();
}

export function addDays(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// "2026-12-27" + "07:00" -> Date for 7 AM IST on that day
export function istDateTime(ymd, hhmm) {
  return new Date(`${ymd}T${hhmm}:00+05:30`);
}

export function fmtTime(date) {
  return timeFormat.format(new Date(date));
}

export function fmtDate(date) {
  return dateFormat.format(new Date(date));
}

export function fmtDateTime(date) {
  return `${fmtDate(date)}, ${fmtTime(date)}`;
}

// All timestamps are stored as timestamptz (UTC). These helpers present and
// compute them in Indian Standard Time, which has no daylight saving.
export const TZ = 'Asia/Kolkata';

export function todayIST() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

export function addDays(ymd, days) {
  const d = new Date(`${ymd}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + days);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}

// "2026-12-27" + "07:00" -> Date for 7 AM IST on that day
export function istDateTime(ymd, hhmm) {
  return new Date(`${ymd}T${hhmm}:00+05:30`);
}

export function fmtTime(date) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(date));
}

export function fmtDate(date) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short' }).format(new Date(date));
}

export function fmtDateTime(date) {
  return `${fmtDate(date)}, ${fmtTime(date)}`;
}

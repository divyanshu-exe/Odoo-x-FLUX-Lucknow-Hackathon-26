// Everything is shown in Indian Standard Time and Indian number format (₹1,23,456.00).
// IST is UTC+5:30 all year (no daylight saving), so calendar maths is plain arithmetic.
const TZ = 'Asia/Kolkata';
export const IST_OFFSET_MS = 330 * 60_000;
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

// Intl formatters are expensive to create and these run for every row and
// chart bar on every render, so each one is built once here and reused.
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const timeFormat = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
const shortDateFormat = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short' });
const monthFormat = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, month: 'short' });
const weekdayFormat = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const longDateFormat = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export const rupees = (paise) => inr.format((paise ?? 0) / 100);

const toDate = (value) => (typeof value === 'string' && value.length === 10 ? new Date(`${value}T12:00:00+05:30`) : new Date(value));

export const time = (value) => timeFormat.format(toDate(value));

export const date = (value) => dateFormat.format(toDate(value));

export const shortDate = (value) => shortDateFormat.format(toDate(value));

export const monthName = (value) => monthFormat.format(toDate(value));

export const dateTime = (value) => `${date(value)}, ${time(value)}`;

// "Sat, 28 Dec"
export const weekdayDate = (value) => weekdayFormat.format(toDate(value));

// "Saturday, 28 December 2026"
export const longDate = (value) => longDateFormat.format(toDate(value));

// { weekday: 'Sat', day: '28', month: 'Dec' }, for calendar-style date chips.
export function dateParts(value) {
  const out = {};
  for (const p of weekdayFormat.formatToParts(toDate(value))) out[p.type] = p.value;
  return { weekday: out.weekday, day: out.day, month: out.month };
}

// "Today", "Tomorrow", "Yesterday", otherwise "Sat, 28 Dec" (calendar days in India).
export function dayName(value) {
  const day = istDay(toDate(value).getTime());
  const today = todayIST();
  if (day === today) return 'Today';
  if (day === addDays(today, 1)) return 'Tomorrow';
  if (day === addDays(today, -1)) return 'Yesterday';
  return weekdayDate(value);
}

// "in 3 h 20 min", "in 2 days", "45 min ago"
export function fromNow(value, now = Date.now()) {
  const diff = toDate(value).getTime() - now;
  const mins = Math.round(Math.abs(diff) / MINUTE);
  let text;
  if (mins < 1) return 'now';
  if (mins < 60) text = `${mins} min`;
  else if (mins < 24 * 60) text = `${Math.floor(mins / 60)} h${mins % 60 ? ` ${mins % 60} min` : ''}`;
  else {
    const days = Math.round(Math.abs(diff) / DAY);
    text = `${days} day${days === 1 ? '' : 's'}`;
  }
  return diff > 0 ? `in ${text}` : `${text} ago`;
}

// Hour of the day in India, 0-23.
export const hourIST = (ms = Date.now()) => new Date(ms + IST_OFFSET_MS).getUTCHours();

// Calendar day in India of a moment (epoch ms), as 'YYYY-MM-DD'
export const istDay = (ms) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);

export const todayIST = () => istDay(Date.now());

export function addDays(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// "2026-12-27" + "07:15" -> "2026-12-27T07:15:00+05:30" (what the API expects)
export const istIso = (ymd, hhmm) => `${ymd}T${hhmm}:00+05:30`;

// "2026-12-27" (+ "07:15") -> epoch ms of that moment in India
export const istMs = (ymd, hhmm = '00:00') => Date.parse(istIso(ymd, hhmm));

// "LATE_CANCEL" -> "Late cancel"; short codes like UPI, LMV or RTO stay in
// capitals, also inside longer codes: "LL_ISSUED" -> "LL issued".
const KEEP = new Set(['UPI', 'GST', 'LL', 'DL', 'RTO', 'PUC', 'RC', 'LMV', 'MCWG', 'SMS', 'PASS', 'FAIL']);
// Names with their own spelling.
const NAMES = { WHATSAPP: 'WhatsApp' };
export const label = (code) => {
  const s = (code ?? '').toString();
  if (KEEP.has(s)) return s;
  const text = s
    .split('_')
    .map((w) => NAMES[w.toUpperCase()] ?? (KEEP.has(w.toUpperCase()) ? w.toUpperCase() : w.toLowerCase()))
    .join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

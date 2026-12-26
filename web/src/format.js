// Everything is shown in Indian Standard Time and Indian number format (₹1,23,456.00).
const TZ = 'Asia/Kolkata';
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export const rupees = (paise) => inr.format((paise ?? 0) / 100);

const toDate = (value) => (typeof value === 'string' && value.length === 10 ? new Date(`${value}T12:00:00+05:30`) : new Date(value));

export const time = (value) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(toDate(value));

export const date = (value) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(toDate(value));

export const dateTime = (value) => `${date(value)}, ${time(value)}`;

export const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

export function addDays(ymd, days) {
  const d = new Date(`${ymd}T12:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + days);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
}

// "2026-12-27" + "07:15" -> "2026-12-27T07:15:00+05:30" (what the API expects)
export const istIso = (ymd, hhmm) => `${ymd}T${hhmm}:00+05:30`;

// "LATE_CANCEL" -> "Late cancel"; short codes like UPI, LMV or RTO stay in capitals.
const KEEP = new Set(['UPI', 'GST', 'LL', 'DL', 'RTO', 'PUC', 'RC', 'LMV', 'MCWG', 'SMS', 'PASS', 'FAIL']);
export const label = (code) => {
  const s = (code ?? '').toString();
  if (KEEP.has(s)) return s;
  return s.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
};

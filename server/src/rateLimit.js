import net from 'node:net';
import { tooManyRequests } from './errors.js';

// Counts failed attempts per key in a fixed window that starts at the first
// failure. Kept in memory: right for this single server process; a restart
// clears it.
const MAX_KEYS = 50_000;

export function failureCounter(windowMs) {
  const entries = new Map(); // key -> { count, resetAt }

  const live = (key, now = Date.now()) => {
    const entry = entries.get(key);
    if (entry && entry.resetAt <= now) {
      entries.delete(key);
      return null;
    }
    return entry ?? null;
  };

  function prune(now) {
    for (const [key, entry] of entries) if (entry.resetAt <= now) entries.delete(key);
    // Still full: drop the oldest keys (a Map keeps insertion order).
    for (const key of entries.keys()) {
      if (entries.size <= MAX_KEYS * 0.9) break;
      entries.delete(key);
    }
  }

  return {
    count: (key) => live(key)?.count ?? 0,
    secondsLeft: (key) => {
      const entry = live(key);
      return entry ? Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000)) : 0;
    },
    add(key) {
      const now = Date.now();
      const entry = live(key, now);
      if (entry) entry.count++;
      else entries.set(key, { count: 1, resetAt: now + windowMs });
      if (entries.size > MAX_KEYS) prune(now);
    },
    clear: (key) => entries.delete(key),
  };
}

// At most `max` failures per key per window. Once reached, check() refuses
// every attempt for that key until the window ends, a correct one too, so
// guessing cannot go on. message(minutes) words the wait.
export function failureLimit(max, windowMs, message) {
  const counter = failureCounter(windowMs);
  return {
    check(key) {
      if (counter.count(key) < max) return;
      const seconds = counter.secondsLeft(key);
      throw tooManyRequests(message(Math.ceil(seconds / 60)), seconds);
    },
    fail: (key) => counter.add(key),
    clear: (key) => counter.clear(key),
  };
}

// The network a client counts as: an IPv4 address as it is, an IPv6 address
// by its /64, because one device can hop between the addresses of its /64.
export function networkKey(ip) {
  const address = String(ip ?? '').replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '');
  if (net.isIPv4(address) || !net.isIPv6(address)) return address;
  const [head, tail = ''] = address.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = address.includes('::') ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right] : left;
  return `${groups.slice(0, 4).map((g) => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

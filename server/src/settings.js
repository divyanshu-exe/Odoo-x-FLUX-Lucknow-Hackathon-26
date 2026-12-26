import { query } from './db.js';

// School-wide settings live in the app_setting table (key -> JSON value),
// so the owner can change rules like the 3-hour cut-off without a code change.
//
// The table is tiny but read several times per booking, so the whole table is
// loaded in one query and kept in memory for TTL_MS. A change in the database
// takes effect within that time. Values are frozen because they are shared.
const TTL_MS = 30_000;
let cached = null; // { loadedAt, values: Map }
let inFlight = null;

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function loadAll() {
  // Concurrent callers share one query instead of each starting their own.
  inFlight ??= query('SELECT key, value FROM app_setting')
    .then(({ rows }) => {
      cached = { loadedAt: Date.now(), values: new Map(rows.map((r) => [r.key, deepFreeze(r.value)])) };
      return cached.values;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export async function getSetting(key, fallback) {
  const values = cached && Date.now() - cached.loadedAt < TTL_MS ? cached.values : await loadAll();
  return values.has(key) ? values.get(key) : fallback;
}

export function getSchool() {
  return getSetting('school', { name: 'FirstGear Driving School', lat: 18.5308, lng: 73.8475 });
}

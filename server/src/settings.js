import { query } from './db.js';

// School-wide settings live in the app_setting table (key -> JSON value),
// so the owner can change rules like the 3-hour cut-off without a code change.
export async function getSetting(key, fallback) {
  const { rows } = await query('SELECT value FROM app_setting WHERE key = $1', [key]);
  return rows.length ? rows[0].value : fallback;
}

export function getSchool() {
  return getSetting('school', { name: 'FirstGear Driving School', lat: 18.5308, lng: 73.8475 });
}

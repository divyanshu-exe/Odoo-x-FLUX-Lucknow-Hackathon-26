import { query } from '../../db.js';
import { getSchool } from '../../settings.js';

// Live data: sunrise and sunset for the school's location from Open-Meteo
// (free, no API key). Stored in the daylight table so the timetable keeps
// working offline with the last values fetched.
export async function refreshDaylight() {
  const school = await getSchool();
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${school.lat}&longitude=${school.lng}` +
    '&daily=sunrise,sunset&past_days=1&forecast_days=14&timezone=Asia%2FKolkata';
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Open-Meteo returned ${res.status}`);
  const { daily } = await res.json();

  for (let i = 0; i < daily.time.length; i++) {
    // Open-Meteo gives local times like "2026-12-26T07:04"; add the IST offset.
    await query(
      `INSERT INTO daylight (on_date, sunrise, sunset, fetched_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (on_date) DO UPDATE SET sunrise = EXCLUDED.sunrise, sunset = EXCLUDED.sunset, fetched_at = now()`,
      [daily.time[i], `${daily.sunrise[i]}:00+05:30`, `${daily.sunset[i]}:00+05:30`]
    );
  }
  return daily.time.length;
}

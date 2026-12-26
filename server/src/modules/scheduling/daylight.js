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

  // All days in one statement. Open-Meteo gives local times like
  // "2026-12-26T07:04"; add the IST offset.
  const ist = (local) => `${local}:00+05:30`;
  await query(
    `INSERT INTO daylight (on_date, sunrise, sunset, fetched_at)
     SELECT d.on_date, d.sunrise, d.sunset, now()
     FROM unnest($1::date[], $2::timestamptz[], $3::timestamptz[]) AS d (on_date, sunrise, sunset)
     ON CONFLICT (on_date) DO UPDATE SET sunrise = EXCLUDED.sunrise, sunset = EXCLUDED.sunset, fetched_at = now()`,
    [daily.time, daily.sunrise.map(ist), daily.sunset.map(ist)]
  );
  return daily.time.length;
}

import { query, withTransaction } from '../../db.js';
import { badRequest, notFound } from '../../errors.js';
import { queryPaginated } from '../../pagination.js';

const smsDateParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

// Reads an e-challan SMS such as:
// "e-challan MH12345678901234 issued for vehicle MH12AB1003 for Red light jumping
//  on 24/12/2026 08:14. Fine amount Rs.500."
// Official Pune messages come from sender CP-MAHPOL-S, but fraudsters fake it,
// so we only read the text and never open links in it.
export function parseChallanSms(text) {
  const clean = text.replace(/\s+/g, ' ');
  const vehicle = clean.match(/\b([A-Z]{2})\s?(\d{1,2})\s?([A-Z]{1,3})\s?(\d{4})\b/);
  const challan = clean.match(/challan\s*(?:no\.?|number)?\s*[:#-]?\s*([A-Z0-9]{8,25})/i);
  const amount = clean.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const when = clean.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\s*(?:at\s*)?(\d{1,2}):(\d{2})\s*([AP]M)?/i);
  const offence = clean.match(/\bfor\s+(?!vehicle\b)([A-Za-z ]{3,60}?)\s+(?:on|at)\s+\d/i);

  const missing = [];
  if (!vehicle) missing.push('vehicle number');
  if (!challan) missing.push('challan number');
  if (!amount) missing.push('amount');
  if (!when) missing.push('date and time');
  if (missing.length) throw badRequest(`Could not read the ${missing.join(', ')} from this SMS. Enter the fine manually.`);

  let hour = Number(when[4]);
  if (when[6]?.toUpperCase() === 'PM' && hour < 12) hour += 12;
  if (when[6]?.toUpperCase() === 'AM' && hour === 12) hour = 0;
  const pad = (n) => String(n).padStart(2, '0');
  return {
    regNo: `${vehicle[1]}${vehicle[2]}${vehicle[3]}${vehicle[4]}`,
    challanNo: challan[1].toUpperCase(),
    amountPaise: Math.round(Number(amount[1].replace(/,/g, '')) * 100),
    offenceAt: `${when[3]}-${pad(when[2])}-${pad(when[1])}T${pad(hour)}:${when[5]}:00+05:30`,
    offence: offence ? offence[1].trim() : null,
  };
}

// Who had the car at that moment? First a lesson (instructor + learner, with
// 5 minutes tolerance either side incl. pick-up travel), then a logged trip.
// No match at all is a finding in itself: the car moved without being logged.
export async function addFine({ regNo, vehicleId, challanNo, amountPaise, offenceAt, offence, source, rawText }) {
  return withTransaction(async (db) => {
    const { rows: v } = await db.query('SELECT id, code FROM vehicle WHERE id = $1 OR reg_no = $2', [vehicleId ?? 0, regNo ?? '']);
    if (!v.length) throw notFound(`Vehicle ${regNo ?? vehicleId}`);
    const vehicle = v[0];

    const { rows: lessons } = await db.query(
      `SELECT l.id, i.person_id AS instructor_person_id, ip.full_name AS instructor_name,
              ln.person_id AS learner_person_id, lp.full_name AS learner_name, l.starts_at
       FROM lesson l
       JOIN instructor i ON i.id = l.instructor_id JOIN person ip ON ip.id = i.person_id
       JOIN learner ln ON ln.id = l.learner_id JOIN person lp ON lp.id = ln.person_id
       WHERE l.vehicle_id = $1 AND l.status IN ('BOOKED', 'DONE', 'NO_SHOW')
         AND tstzrange(l.starts_at - make_interval(mins => l.travel_before_min) - INTERVAL '5 minutes',
                       l.ends_at + INTERVAL '5 minutes') @> $2::timestamptz
       LIMIT 1`,
      [vehicle.id, offenceAt]
    );
    const { rows: trips } = lessons.length
      ? { rows: [] }
      : await db.query(
          `SELECT u.id, u.driver_person_id, p.full_name AS driver_name, u.purpose
           FROM vehicle_usage u JOIN person p ON p.id = u.driver_person_id
           WHERE u.vehicle_id = $1 AND tstzrange(u.out_at, COALESCE(u.in_at, now())) @> $2::timestamptz
           LIMIT 1`,
          [vehicle.id, offenceAt]
        );

    const lesson = lessons[0];
    const trip = trips[0];
    const { rows } = await db.query(
      `INSERT INTO traffic_fine (challan_no, vehicle_id, offence_at, offence, amount_paise, source, raw_text,
                                 matched_lesson_id, matched_usage_id, responsible_person_id, learner_person_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
      [challanNo, vehicle.id, offenceAt, offence, amountPaise, source, rawText ?? null,
       lesson?.id ?? null, trip?.id ?? null,
       lesson?.instructor_person_id ?? trip?.driver_person_id ?? null, lesson?.learner_person_id ?? null,
       lesson || trip ? 'ASSIGNED' : 'UNMATCHED']
    );
    return {
      fine: rows[0],
      vehicle: vehicle.code,
      match: lesson
        ? { type: 'LESSON', lessonId: lesson.id, instructor: lesson.instructor_name, learner: lesson.learner_name }
        : trip
          ? { type: 'TRIP', usageId: trip.id, driver: trip.driver_name, purpose: trip.purpose }
          : { type: 'NONE', message: 'No lesson or logged trip at that time: the car moved without being logged.' },
    };
  });
}

export async function listFines({ status = null, q = null, page, pageSize } = {}) {
  const search = q?.trim() || null;
  return queryPaginated({
    selectSql: 'SELECT f.*, v.code AS vehicle_code, rp.full_name AS responsible_name, lp.full_name AS learner_name',
    fromWhereSql: `FROM traffic_fine f
                   JOIN vehicle v ON v.id = f.vehicle_id
                   LEFT JOIN person rp ON rp.id = f.responsible_person_id
                   LEFT JOIN person lp ON lp.id = f.learner_person_id
                   WHERE ($1::text IS NULL OR f.status = $1)
                     AND ($2::text IS NULL
                          OR f.challan_no ILIKE '%' || $2 || '%'
                          OR v.code ILIKE '%' || $2 || '%'
                          OR COALESCE(f.offence, '') ILIKE '%' || $2 || '%'
                          OR COALESCE(rp.full_name, '') ILIKE '%' || $2 || '%'
                          OR COALESCE(lp.full_name, '') ILIKE '%' || $2 || '%')`,
    orderSql: 'ORDER BY f.offence_at DESC',
    params: [status, search],
    page,
    pageSize: pageSize ?? 15,
  });
}

// A realistic SMS for the demo, pointing at a real past lesson on Car 3.
export async function sampleSms() {
  const { rows } = await query(
    `SELECT l.starts_at, v.reg_no FROM lesson l JOIN vehicle v ON v.id = l.vehicle_id
     WHERE v.code = 'Car 3' AND l.status = 'DONE' ORDER BY l.starts_at DESC LIMIT 1`
  );
  if (!rows.length) return { text: '' };
  const t = new Date(rows[0].starts_at.getTime() + 20 * 60_000);
  const p = Object.fromEntries(smsDateParts.formatToParts(t).map((x) => [x.type, x.value]));
  const challan = `MH${String(t.getTime()).slice(-12)}`;
  return {
    text: `Dear Vehicle Owner, e-challan ${challan} issued for vehicle ${rows[0].reg_no} for Red light jumping on ${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}. Fine amount Rs.500. -CP-MAHPOL-S`,
  };
}

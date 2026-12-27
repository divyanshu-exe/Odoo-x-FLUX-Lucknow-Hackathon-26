import { inTransaction, pool, query, withTransaction } from '../../db.js';
import { badRequest, conflict, notFound } from '../../errors.js';
import { queueMessage, queueMessages } from '../../notify.js';
import { queryPaginated, paginateArray } from '../../pagination.js';
import { getSchool, getSetting } from '../../settings.js';
import { addDays, fmtTime, hourIST, istDateTime, todayIST } from '../../time.js';
import { bookedText, cancelledBySchoolText, movedText, reminderText } from './messages.js';

const MINUTES = { CAR: 45, SCOOTER: 30, TEST_DAY: 180 };

// ---------------------------------------------------------------- helpers

function haversineKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function clampTravelMinutes(rawMinutes) {
  return Math.min(60, Math.max(10, Math.ceil(rawMinutes / 5) * 5));
}

// Road travel time via OSRM, falling back to Haversine (1.4x road factor)
// when offline or if the routing service times out.
export async function roadTravelMinutes(fromLat, fromLng, toLat, toLng) {
  if (fromLat == null || fromLng == null || toLat == null || toLng == null) return 15;
  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${fromLng},${fromLat};${toLng},${toLat}?overview=false`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const data = await res.json();
      const durationSec = data?.routes?.[0]?.duration;
      if (typeof durationSec === 'number' && durationSec > 0) {
        return clampTravelMinutes(durationSec / 60);
      }
    }
  } catch {
    // Offline or OSRM unavailable: fall back to Haversine estimate below.
  }
  const speed = Number(await getSetting('pickup_speed_kmh', 18));
  const minutes = ((haversineKm(fromLat, fromLng, toLat, toLng) * 1.4) / speed) * 60;
  return clampTravelMinutes(minutes);
}

// Drive time from `origin` (defaults to the school) to the learner's pick-up point.
export async function pickupTravelMinutes(lat, lng, origin = null) {
  if (lat == null || lng == null) return 15;
  const from = origin?.lat != null && origin?.lng != null ? origin : await getSchool();
  return roadTravelMinutes(from.lat, from.lng, lat, lng);
}

// If the instructor finished a pick-up lesson within 90 minutes before this
// slot, start the next pick-up drive from that learner's location.
async function previousDropoffOrigin(db, instructorId, startsAt) {
  const { rows } = await db.query(
    `SELECT l.pickup, p.pickup_lat, p.pickup_lng
     FROM lesson l
     JOIN learner ln ON ln.id = l.learner_id
     JOIN person p ON p.id = ln.person_id
     WHERE l.instructor_id = $1
       AND l.status IN ('BOOKED', 'DONE')
       AND l.ends_at <= $2
       AND l.ends_at >= ($2::timestamptz - INTERVAL '90 minutes')
       AND (l.ends_at AT TIME ZONE 'Asia/Kolkata')::date = ($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
     ORDER BY l.ends_at DESC
     LIMIT 1`,
    [instructorId, startsAt]
  );
  const prev = rows[0];
  if (prev?.pickup && prev.pickup_lat != null && prev.pickup_lng != null) {
    return { lat: Number(prev.pickup_lat), lng: Number(prev.pickup_lng) };
  }
  return null;
}

async function resourceId(db, kind, refId) {
  const { rows } = await db.query('SELECT id FROM resource WHERE kind = $1 AND ref_id = $2', [kind, refId]);
  if (!rows.length) throw notFound(kind.toLowerCase());
  return rows[0].id;
}

// Learner + active course + countdown in one query.
export async function loadLearner(db, learnerId) {
  const { rows } = await db.query(
    `SELECT ln.id, ln.wants_woman_instructor, ln.preferred_instructor_id,
            p.full_name, p.phone, p.preferred_lang, p.pickup_lat, p.pickup_lng,
            e.id AS enrollment_id, c.code AS course_code, c.name AS course_name, c.vehicle_kind,
            c.priced_per_lesson, c.price_paise, c.extra_lesson_price_paise, c.lesson_minutes,
            b.lessons_included, b.used, b.booked, b.left_to_book
     FROM learner ln
     JOIN person p ON p.id = ln.person_id
     LEFT JOIN LATERAL (
       SELECT * FROM enrollment WHERE learner_id = ln.id AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1
     ) e ON true
     LEFT JOIN course c ON c.id = e.course_id
     LEFT JOIN enrollment_balance b ON b.enrollment_id = e.id
     WHERE ln.id = $1`,
    [learnerId]
  );
  if (!rows.length) throw notFound('Learner');
  return rows[0];
}

// The car and instructor a learner has used most. Test day uses the same car.
export async function usualResources(db, learnerId) {
  const { rows } = await db.query(
    `SELECT
       (SELECT vehicle_id FROM lesson WHERE learner_id = $1 AND status = 'DONE'
        GROUP BY vehicle_id ORDER BY count(*) DESC, max(starts_at) DESC LIMIT 1) AS vehicle_id,
       (SELECT instructor_id FROM lesson WHERE learner_id = $1 AND status = 'DONE'
        GROUP BY instructor_id ORDER BY count(*) DESC, max(starts_at) DESC LIMIT 1) AS instructor_id`,
    [learnerId]
  );
  return rows[0];
}

// Decides what kind of lesson the next booking is, and its length and price.
function planLesson(ctx, input) {
  if (input.kind === 'TRIAL') {
    const vehicleKind = input.vehicleKind ?? ctx.vehicle_kind;
    if (!vehicleKind) throw badRequest('Choose car or scooter for the trial lesson.');
    return { kind: 'TRIAL', vehicleKind, minutes: MINUTES[vehicleKind], pricePaise: 0, enrollmentId: null };
  }
  if (!ctx.enrollment_id) throw badRequest('This learner has no active course yet. Enrol them first, or book a trial.');
  const base = { vehicleKind: ctx.vehicle_kind, minutes: ctx.lesson_minutes, enrollmentId: ctx.enrollment_id };
  if (input.kind === 'TEST_DAY') return { ...base, kind: 'TEST_DAY', minutes: input.durationMinutes ?? MINUTES.TEST_DAY, pricePaise: 0 };
  if (ctx.priced_per_lesson) return { ...base, kind: 'REFRESHER', pricePaise: ctx.price_paise };
  if (ctx.left_to_book > 0) return { ...base, kind: 'PRACTICAL', pricePaise: 0 };
  return { ...base, kind: 'EXTRA', pricePaise: ctx.extra_lesson_price_paise };
}

async function isBeginner(ctx, kind) {
  const limit = Number(await getSetting('beginner_dark_lessons', 5));
  return ['PRACTICAL', 'TRIAL'].includes(kind) && (ctx.used ?? 0) + (ctx.booked ?? 0) < limit;
}

async function daylightFor(db, startsAt) {
  const { rows } = await db.query(
    `SELECT sunrise, sunset FROM daylight WHERE on_date = ($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date`,
    [startsAt]
  );
  return rows[0] ?? null;
}

export async function findFreeInstructor(db, { vehicleKind, from, to, womanOnly = false, exclude = 0, prefer = null }) {
  const { rows } = await db.query(
    `SELECT i.id, p.full_name AS name, i.gender
     FROM instructor i
     JOIN person p ON p.id = i.person_id
     JOIN resource r ON r.kind = 'INSTRUCTOR' AND r.ref_id = i.id
     WHERE i.active AND i.id <> $5 AND $1 = ANY (i.vehicle_kinds)
       AND (NOT $4 OR i.gender = 'F')
       AND EXISTS (SELECT 1 FROM instructor_shift s WHERE s.instructor_id = i.id
                   AND ($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::time >= s.starts
                   AND ($3::timestamptz AT TIME ZONE 'Asia/Kolkata')::time <= s.ends)
       AND NOT EXISTS (SELECT 1 FROM resource_hold h WHERE h.resource_id = r.id AND h.slot && tstzrange($2, $3))
     ORDER BY (i.id = $6) DESC NULLS LAST, i.id
     LIMIT 1`,
    [vehicleKind, from, to, womanOnly, exclude, prefer]
  );
  return rows[0] ?? null;
}

export async function findFreeVehicle(db, { vehicleKind, from, to, exclude = 0, prefer = null }) {
  const { rows } = await db.query(
    `SELECT v.id, v.code
     FROM vehicle v
     JOIN resource r ON r.kind = 'VEHICLE' AND r.ref_id = v.id
     WHERE v.active AND v.kind = $1 AND v.id <> $4
       AND NOT EXISTS (SELECT 1 FROM resource_hold h WHERE h.resource_id = r.id AND h.slot && tstzrange($2, $3))
     ORDER BY (v.id = $5) DESC NULLS LAST, v.id
     LIMIT 1`,
    [vehicleKind, from, to, exclude, prefer]
  );
  return rows[0] ?? null;
}

async function checkInstructor(db, instructorId, vehicleKind, womanOnly, from, to) {
  const { rows } = await db.query(
    `SELECT i.id, p.full_name AS name, i.gender, i.active, $2 = ANY (i.vehicle_kinds) AS teaches,
            EXISTS (SELECT 1 FROM instructor_shift s WHERE s.instructor_id = i.id
                    AND ($3::timestamptz AT TIME ZONE 'Asia/Kolkata')::time >= s.starts
                    AND ($4::timestamptz AT TIME ZONE 'Asia/Kolkata')::time <= s.ends) AS in_shift
     FROM instructor i JOIN person p ON p.id = i.person_id
     WHERE i.id = $1`,
    [instructorId, vehicleKind, from, to]
  );
  const i = rows[0];
  if (!i || !i.active) throw notFound('Instructor');
  if (!i.teaches) throw badRequest(`${i.name} does not teach on a ${vehicleKind.toLowerCase()}.`);
  if (womanOnly && i.gender !== 'F') throw badRequest('This learner asked for a woman instructor.');
  if (!i.in_shift) throw badRequest(`${i.name} is not on shift at that time.`);
  return i;
}

async function checkVehicle(db, vehicleId, vehicleKind) {
  const { rows } = await db.query('SELECT id, code, kind, active FROM vehicle WHERE id = $1', [vehicleId]);
  const v = rows[0];
  if (!v || !v.active) throw notFound('Vehicle');
  if (v.kind !== vehicleKind) throw badRequest(`${v.code} is not a ${vehicleKind.toLowerCase()}.`);
  return v;
}

// The instructor and vehicle are busy from the moment they leave for the
// pick-up; the learner only for the lesson itself. One INSERT writes all three
// holds, so if any of them overlaps, PostgreSQL rejects the whole booking.
async function addLessonHolds(db, lesson) {
  await db.query(
    `INSERT INTO resource_hold (resource_id, slot, lesson_id, reason)
     SELECT r.id,
            CASE WHEN r.kind = 'LEARNER' THEN tstzrange($2, $3)
                 ELSE tstzrange($2::timestamptz - make_interval(mins => $4::int), $3) END,
            $1, 'LESSON'
     FROM resource r
     WHERE (r.kind = 'INSTRUCTOR' AND r.ref_id = $5)
        OR (r.kind = 'VEHICLE' AND r.ref_id = $6)
        OR (r.kind = 'LEARNER' AND r.ref_id = $7)`,
    [lesson.id, lesson.starts_at, lesson.ends_at, lesson.travel_before_min, lesson.instructor_id, lesson.vehicle_id, lesson.learner_id]
  );
}

export async function insertLessonWithHolds(db, l) {
  const { rows } = await db.query(
    `INSERT INTO lesson (enrollment_id, learner_id, instructor_id, vehicle_id, kind, starts_at, ends_at,
                         pickup, travel_before_min, price_paise, booked_by, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING *`,
    [l.enrollmentId, l.learnerId, l.instructorId, l.vehicleId, l.kind, l.startsAt, l.endsAt,
     l.pickup ?? false, l.travelMinutes ?? 0, l.pricePaise ?? 0, l.bookedBy ?? 'STAFF', l.status ?? 'BOOKED']
  );
  await addLessonHolds(db, rows[0]);
  return rows[0];
}

// ---------------------------------------------------------------- booking

// input: { learnerId, startsAt, pickup, instructorId?, vehicleId?, kind? ('TRIAL' | 'TEST_DAY'),
//          vehicleKind? (trial), durationMinutes? (test day), confirmExtraCharge?, allowDark?, bookedBy? }
// Pass `client` to run inside a caller's transaction (enrolment uses this for trials).
export async function bookLesson(input, client = null) {
  return inTransaction(client, async (db) => {
    const ctx = await loadLearner(db, input.learnerId);
    const plan = planLesson(ctx, input);

    const startsAt = new Date(input.startsAt);
    if (Number.isNaN(startsAt.getTime())) throw badRequest('Invalid start time.');
    if (startsAt.getUTCSeconds() !== 0 || startsAt.getUTCMinutes() % 15 !== 0) {
      throw badRequest('Lessons start on a 15-minute grid, for example 7:00 or 7:15.');
    }
    if (startsAt <= new Date()) throw badRequest('Pick a time in the future.');

    if (plan.kind === 'EXTRA' && !input.confirmExtraCharge) {
      throw conflict(
        `All ${ctx.lessons_included} course lessons are used or booked. This will be an extra lesson at ₹${plan.pricePaise / 100} + GST.`,
        { requiresConfirmation: true, pricePaise: plan.pricePaise }
      );
    }

    const endsAt = new Date(startsAt.getTime() + plan.minutes * 60_000);
    const initialOrigin = input.pickup && input.instructorId
      ? await previousDropoffOrigin(db, input.instructorId, startsAt)
      : null;
    let travel = input.pickup ? await pickupTravelMinutes(ctx.pickup_lat, ctx.pickup_lng, initialOrigin) : 0;
    let from = new Date(startsAt.getTime() - travel * 60_000);

    // Beginners do not drive in the dark (sunrise/sunset from Open-Meteo).
    if (!input.allowDark && (await isBeginner(ctx, plan.kind))) {
      const day = await daylightFor(db, startsAt);
      if (day && (startsAt < day.sunrise || endsAt > day.sunset)) {
        throw badRequest(
          `Beginners are not booked in the dark. Sunrise is ${fmtTime(day.sunrise)} and sunset ${fmtTime(day.sunset)} that day.`
        );
      }
    }

    const usual = await usualResources(db, ctx.id);
    const womanOnly = ctx.wants_woman_instructor;
    const instructor = input.instructorId
      ? await checkInstructor(db, input.instructorId, plan.vehicleKind, womanOnly, from, endsAt)
      : await findFreeInstructor(db, {
          vehicleKind: plan.vehicleKind, from, to: endsAt, womanOnly,
          prefer: ctx.preferred_instructor_id ?? usual.instructor_id,
        });
    if (!instructor) throw conflict(womanOnly ? 'No woman instructor is free at that time.' : 'No instructor is free at that time.');

    if (input.pickup && !input.instructorId) {
      const dropoffOrigin = await previousDropoffOrigin(db, instructor.id, startsAt);
      if (dropoffOrigin) {
        const nextTravel = await pickupTravelMinutes(ctx.pickup_lat, ctx.pickup_lng, dropoffOrigin);
        if (nextTravel !== travel) {
          travel = nextTravel;
          from = new Date(startsAt.getTime() - travel * 60_000);
          await checkInstructor(db, instructor.id, plan.vehicleKind, womanOnly, from, endsAt);
        }
      }
    }

    const vehicle = input.vehicleId
      ? await checkVehicle(db, input.vehicleId, plan.vehicleKind)
      : await findFreeVehicle(db, { vehicleKind: plan.vehicleKind, from, to: endsAt, prefer: usual.vehicle_id });
    if (!vehicle) throw conflict(`No ${plan.vehicleKind.toLowerCase()} is free at that time.`);

    const lesson = await insertLessonWithHolds(db, {
      enrollmentId: plan.enrollmentId, learnerId: ctx.id, instructorId: instructor.id, vehicleId: vehicle.id,
      kind: plan.kind, startsAt, endsAt, pickup: Boolean(input.pickup), travelMinutes: travel,
      pricePaise: plan.pricePaise, bookedBy: input.bookedBy ?? 'STAFF',
    });

    const view = { ...lesson, instructor_name: instructor.name, vehicle_code: vehicle.code, learner_name: ctx.full_name };
    if (plan.kind !== 'TEST_DAY') {
      await queueMessage(db, { phone: ctx.phone, template: 'lesson_booked', body: bookedText(view) });
    }
    return { lesson: view, kind: plan.kind, pricePaise: plan.pricePaise, travelMinutes: travel };
  });
}

// Books `weeks` consecutive weekly lessons at the same weekday & time inside
// one transaction: if any week clashes or fails validation, all are rolled back.
export async function bookRecurringLessons({ weeks, ...input }) {
  const count = Number(weeks);
  if (!Number.isInteger(count) || count < 2 || count > 12) {
    throw badRequest('Choose between 2 and 12 weeks for recurring bookings.');
  }
  const baseStart = new Date(input.startsAt);
  if (Number.isNaN(baseStart.getTime())) throw badRequest('Invalid start time.');

  return withTransaction(async (db) => {
    const booked = [];
    for (let w = 0; w < count; w++) {
      const startsAt = new Date(baseStart.getTime() + w * 7 * 86_400_000).toISOString();
      booked.push(await bookLesson({ ...input, startsAt }, db));
    }
    return {
      count: booked.length,
      lessons: booked.map((b) => b.lesson),
      totalPricePaise: booked.reduce((sum, b) => sum + b.pricePaise, 0),
    };
  });
}

// Learner or school cancels. The database clock decides the 3-hour rule,
// so changing the phone's time cannot dodge it.
export async function cancelLesson(lessonId, by) {
  return withTransaction(async (db) => {
    const hours = Number(await getSetting('late_cancel_hours', 3));
    const { rows } = await db.query(
      `UPDATE lesson
       SET status = CASE WHEN $2 = 'LEARNER' AND starts_at - now() < make_interval(hours => $3::int)
                         THEN 'LATE_CANCEL' ELSE 'CANCELLED' END,
           cancelled_by = $2,
           cancelled_at = now()
       WHERE id = $1 AND status = 'BOOKED' AND starts_at > now()
       RETURNING *`,
      [lessonId, by, hours]
    );
    if (!rows.length) {
      const found = await db.query('SELECT 1 FROM lesson WHERE id = $1', [lessonId]);
      if (!found.rows.length) throw notFound('Lesson');
      throw badRequest('Only upcoming booked lessons can be cancelled.');
    }
    // Free the slot for others, even when a late cancel still counts as used.
    await db.query('DELETE FROM resource_hold WHERE lesson_id = $1', [lessonId]);
    const lesson = rows[0];
    const late = lesson.status === 'LATE_CANCEL';
    return {
      lesson,
      countsAgainstCourse: late,
      message: late
        ? `Cancelled less than ${hours} hours before the start, so this lesson counts as used.`
        : 'Cancelled. This lesson does not count against the course.',
    };
  });
}

export async function markNoShow(lessonId) {
  const { rows } = await query(
    `UPDATE lesson SET status = 'NO_SHOW' WHERE id = $1 AND status = 'BOOKED' AND starts_at <= now() RETURNING *`,
    [lessonId]
  );
  if (!rows.length) throw badRequest('Only a booked lesson that has already started can be marked as a no-show.');
  return rows[0];
}

// Moves every booked lesson off an instructor or vehicle for [from, to), then
// blocks that time. Used for sick calls (here) and breakdowns (fleet module).
// Lessons that cannot be moved are cancelled by the school and never counted.
export async function freeResource({ kind, refId, from, to, reason, note }, client = null) {
  return inTransaction(client, async (db) => {
    const rid = await resourceId(db, kind, refId);
    const { rows: affected } = await db.query(
      `SELECT l.*, v.kind AS vehicle_kind, ln.wants_woman_instructor, p.phone
       FROM resource_hold h
       JOIN lesson l ON l.id = h.lesson_id
       JOIN vehicle v ON v.id = l.vehicle_id
       JOIN learner ln ON ln.id = l.learner_id
       JOIN person p ON p.id = ln.person_id
       WHERE h.resource_id = $1 AND h.slot && tstzrange($2, $3) AND l.status = 'BOOKED'
       ORDER BY l.starts_at
       FOR UPDATE OF l`,
      [rid, from, to]
    );

    const moved = [];
    const cancelled = [];
    const messages = [];
    for (const l of affected) {
      const legFrom = new Date(l.starts_at.getTime() - l.travel_before_min * 60_000);
      // Drop this lesson's hold on the resource we are freeing, then look for a replacement.
      await db.query('DELETE FROM resource_hold WHERE lesson_id = $1 AND resource_id = $2', [l.id, rid]);
      const replacement =
        kind === 'INSTRUCTOR'
          ? await findFreeInstructor(db, { vehicleKind: l.vehicle_kind, from: legFrom, to: l.ends_at, womanOnly: l.wants_woman_instructor, exclude: refId })
          : await findFreeVehicle(db, { vehicleKind: l.vehicle_kind, from: legFrom, to: l.ends_at, exclude: refId });

      if (replacement) {
        const column = kind === 'INSTRUCTOR' ? 'instructor_id' : 'vehicle_id';
        await db.query(`UPDATE lesson SET ${column} = $2 WHERE id = $1`, [l.id, replacement.id]);
        const newRid = await resourceId(db, kind, replacement.id);
        await db.query(
          `INSERT INTO resource_hold (resource_id, slot, lesson_id, reason) VALUES ($1, tstzrange($2, $3), $4, 'LESSON')`,
          [newRid, legFrom, l.ends_at, l.id]
        );
        const what = kind === 'INSTRUCTOR' ? `your instructor is now ${replacement.name}` : `you will drive ${replacement.code}`;
        messages.push({ phone: l.phone, template: 'lesson_moved', body: movedText(l, what) });
        moved.push({ lessonId: l.id, startsAt: l.starts_at, movedTo: replacement.name ?? replacement.code });
      } else {
        await db.query(
          `UPDATE lesson SET status = 'CANCELLED', cancelled_by = 'SCHOOL', cancelled_at = now() WHERE id = $1`,
          [l.id]
        );
        await db.query('DELETE FROM resource_hold WHERE lesson_id = $1', [l.id]);
        messages.push({ phone: l.phone, template: 'lesson_cancelled_school', body: cancelledBySchoolText(l) });
        cancelled.push({ lessonId: l.id, startsAt: l.starts_at });
      }
    }

    await db.query(
      'INSERT INTO resource_hold (resource_id, slot, reason, note) VALUES ($1, tstzrange($2, $3), $4, $5)',
      [rid, from, to, reason, note ?? null]
    );
    await queueMessages(db, messages);
    return { moved, cancelled };
  });
}

// Sick or on leave for the rest of a day (from now if the day is today).
export async function markInstructorUnavailable(instructorId, { date, reason, note }) {
  const dayStart = istDateTime(date, '06:00');
  const to = istDateTime(date, '20:00');
  const from = new Date(Math.max(dayStart.getTime(), Date.now()));
  if (from >= to) throw badRequest('That day is already over.');
  return freeResource({ kind: 'INSTRUCTOR', refId: instructorId, from, to, reason, note });
}

// ---------------------------------------------------------------- reading

// The instructor picked on the booking screen must teach this vehicle and suit the learner.
async function checkChosenInstructor(ctx, instructorId, vehicleKind) {
  const { rows: inst } = await pool.query(
    `SELECT i.id, p.full_name AS name, i.gender, i.active, $2 = ANY (i.vehicle_kinds) AS teaches
     FROM instructor i JOIN person p ON p.id = i.person_id WHERE i.id = $1`,
    [instructorId, vehicleKind]
  );
  const chosen = inst[0];
  if (!chosen || !chosen.active) throw notFound('Instructor');
  if (!chosen.teaches) throw badRequest(`${chosen.name} does not teach on a ${vehicleKind.toLowerCase()}.`);
  if (ctx.wants_woman_instructor && chosen.gender !== 'F') {
    throw badRequest('This learner asked for a woman instructor.');
  }
}

// Free slots for one learner on one day. Every 15 minutes from 6 AM to 8 PM we
// look for a free instructor (right vehicle kind, woman if requested, on shift,
// no overlapping hold incl. pick-up travel) and a free vehicle of that kind.
export async function availability({ learnerId, date, pickup, vehicleKind, instructorId = null }) {
  const ctx = await loadLearner(pool, learnerId);
  const plan = planLesson(ctx, { kind: ctx.enrollment_id ? undefined : 'TRIAL', vehicleKind });
  // These lookups do not depend on each other, so they share one round trip of waiting.
  const [, travel, usual, beginner, day] = await Promise.all([
    instructorId != null ? checkChosenInstructor(ctx, instructorId, plan.vehicleKind) : null,
    pickup ? pickupTravelMinutes(ctx.pickup_lat, ctx.pickup_lng) : 0,
    usualResources(pool, ctx.id),
    isBeginner(ctx, plan.kind),
    query('SELECT sunrise, sunset FROM daylight WHERE on_date = $1', [date]),
  ]);
  const preferInstructor = instructorId ?? ctx.preferred_instructor_id ?? usual.instructor_id;

  const { rows } = await query(
    `WITH slots AS (
       SELECT s AS starts_at, s + make_interval(mins => $2::int) AS ends_at
       FROM generate_series(($1::date + TIME '06:00') AT TIME ZONE 'Asia/Kolkata',
                            ($1::date + TIME '20:00') AT TIME ZONE 'Asia/Kolkata' - make_interval(mins => $2::int),
                            INTERVAL '15 minutes') AS s
     )
     SELECT sl.starts_at, sl.ends_at,
            i.id AS instructor_id, i.name AS instructor_name, i.gender AS instructor_gender,
            v.id AS vehicle_id, v.code AS vehicle_code,
            (d.on_date IS NOT NULL AND (sl.starts_at < d.sunrise OR sl.ends_at > d.sunset)) AS dark
     FROM slots sl
     CROSS JOIN LATERAL (
       SELECT i.id, p.full_name AS name, i.gender
       FROM instructor i
       JOIN person p ON p.id = i.person_id
       JOIN resource r ON r.kind = 'INSTRUCTOR' AND r.ref_id = i.id
       WHERE i.active AND $4 = ANY (i.vehicle_kinds) AND (NOT $5 OR i.gender = 'F')
         AND ($9::bigint IS NULL OR i.id = $9)
         AND EXISTS (SELECT 1 FROM instructor_shift s WHERE s.instructor_id = i.id
                     AND ((sl.starts_at - make_interval(mins => $3::int)) AT TIME ZONE 'Asia/Kolkata')::time >= s.starts
                     AND (sl.ends_at AT TIME ZONE 'Asia/Kolkata')::time <= s.ends)
         AND NOT EXISTS (SELECT 1 FROM resource_hold h WHERE h.resource_id = r.id
                         AND h.slot && tstzrange(sl.starts_at - make_interval(mins => $3::int), sl.ends_at))
       ORDER BY (i.id = $6) DESC NULLS LAST, i.id
       LIMIT 1
     ) i
     CROSS JOIN LATERAL (
       SELECT v.id, v.code
       FROM vehicle v
       JOIN resource r ON r.kind = 'VEHICLE' AND r.ref_id = v.id
       WHERE v.active AND v.kind = $4
         AND NOT EXISTS (SELECT 1 FROM resource_hold h WHERE h.resource_id = r.id
                         AND h.slot && tstzrange(sl.starts_at - make_interval(mins => $3::int), sl.ends_at))
       ORDER BY (v.id = $7) DESC NULLS LAST, v.id
       LIMIT 1
     ) v
     LEFT JOIN daylight d ON d.on_date = $1::date
     WHERE sl.starts_at > now()
       AND NOT EXISTS (SELECT 1 FROM resource_hold h JOIN resource r ON r.id = h.resource_id
                       WHERE r.kind = 'LEARNER' AND r.ref_id = $8 AND h.slot && tstzrange(sl.starts_at, sl.ends_at))
     ORDER BY sl.starts_at`,
    [date, plan.minutes, travel, plan.vehicleKind, ctx.wants_woman_instructor, preferInstructor, usual.vehicle_id, ctx.id, instructorId]
  );

  return {
    learner: { id: ctx.id, name: ctx.full_name, course: ctx.course_name, wantsWomanInstructor: ctx.wants_woman_instructor },
    kind: plan.kind,
    minutes: plan.minutes,
    pricePaise: plan.pricePaise,
    travelMinutes: travel,
    beginner,
    daylight: day.rows[0] ?? null,
    slots: rows.map((r) => ({
      ...r,
      usualInstructor: r.instructor_id === preferInstructor,
      blocked: beginner && r.dark ? 'Beginners are not booked in the dark' : null,
    })),
  };
}

export async function timetable(date, { vehicleKind = null, q = null, view = 'instructors', page, pageSize } = {}) {
  const dayStart = istDateTime(date, '06:00');
  const dayEnd = istDateTime(date, '20:00');
  const search = q?.trim() || null;
  const [instructors, vehicles, lessons, blocks, day] = await Promise.all([
    query(
      `SELECT i.id, p.full_name AS name, i.gender, i.vehicle_kinds,
              array_agg(to_char(s.starts, 'HH24:MI') || '-' || to_char(s.ends, 'HH24:MI') ORDER BY s.starts) AS shifts
       FROM instructor i
       JOIN person p ON p.id = i.person_id
       LEFT JOIN instructor_shift s ON s.instructor_id = i.id
       WHERE i.active
         AND ($1::text IS NULL OR $1 = ANY (i.vehicle_kinds))
         AND ($2::text IS NULL OR p.full_name ILIKE '%' || $2 || '%')
       GROUP BY i.id, p.full_name
       ORDER BY p.full_name`,
      [vehicleKind, search]
    ),
    query(
      `SELECT id, code, reg_no, kind FROM vehicle
       WHERE active
         AND ($1::text IS NULL OR kind = $1)
         AND ($2::text IS NULL OR code ILIKE '%' || $2 || '%' OR reg_no ILIKE '%' || $2 || '%')
       ORDER BY kind, id`,
      [vehicleKind, search]
    ),
    query(
      `SELECT l.id, l.kind, l.status, l.starts_at, l.ends_at, l.pickup, l.travel_before_min,
              l.instructor_id, l.vehicle_id, l.learner_id, p.full_name AS learner_name, v.code AS vehicle_code
       FROM lesson l
       JOIN learner ln ON ln.id = l.learner_id
       JOIN person p ON p.id = ln.person_id
       JOIN vehicle v ON v.id = l.vehicle_id
       WHERE l.starts_at < $2 AND l.ends_at > $1 AND l.status IN ('BOOKED', 'DONE', 'NO_SHOW')
         AND ($3::text IS NULL OR v.kind = $3)
       ORDER BY l.starts_at`,
      [dayStart, dayEnd, vehicleKind]
    ),
    query(
      `SELECT h.id, h.reason, h.note, lower(h.slot) AS starts_at, upper(h.slot) AS ends_at, r.kind, r.ref_id
       FROM resource_hold h
       JOIN resource r ON r.id = h.resource_id
       WHERE h.lesson_id IS NULL AND r.kind <> 'LEARNER' AND h.slot && tstzrange($1, $2)`,
      [dayStart, dayEnd]
    ),
    query('SELECT sunrise, sunset FROM daylight WHERE on_date = $1', [date]),
  ]);

  const totalBooked = lessons.rows.filter((l) => l.status === 'BOOKED').length;
  if (!page) {
    return {
      date, dayStart, dayEnd, totalBooked,
      instructors: instructors.rows,
      vehicles: vehicles.rows,
      lessons: lessons.rows,
      blocks: blocks.rows,
      daylight: day.rows[0] ?? null,
    };
  }

  const pagedRows = paginateArray(view === 'vehicles' ? vehicles.rows : instructors.rows, page, pageSize ?? 20);
  const shownIds = new Set(pagedRows.items.map((r) => r.id));
  const idKey = view === 'vehicles' ? 'vehicle_id' : 'instructor_id';
  const holdKind = view === 'vehicles' ? 'VEHICLE' : 'INSTRUCTOR';

  return {
    date, dayStart, dayEnd, totalBooked,
    instructors: view === 'instructors' ? pagedRows.items : instructors.rows,
    vehicles: view === 'vehicles' ? pagedRows.items : vehicles.rows,
    lessons: lessons.rows.filter((l) => shownIds.has(l[idKey])),
    blocks: blocks.rows.filter((b) => b.kind === holdKind && shownIds.has(b.ref_id)),
    daylight: day.rows[0] ?? null,
    pagination: { page: pagedRows.page, pageSize: pagedRows.pageSize, total: pagedRows.total, totalPages: pagedRows.totalPages },
  };
}

export async function findBookableLearners(opts = {}) {
  const { q = null, vehicleKind = null, hasCourse = null, learnerId = null, page, pageSize } =
    typeof opts === 'string' || opts == null ? { q: opts ?? null } : opts;
  const search = q?.trim() || null;
  return queryPaginated({
    selectSql: `SELECT ln.id, p.full_name, p.phone, ln.wants_woman_instructor, ln.preferred_instructor_id,
                       c.name AS course_name, c.vehicle_kind, b.lessons_included, b.used, b.booked, b.left_to_book`,
    fromWhereSql: `FROM learner ln
                   JOIN person p ON p.id = ln.person_id
                   LEFT JOIN enrollment e ON e.learner_id = ln.id AND e.status = 'ACTIVE'
                   LEFT JOIN course c ON c.id = e.course_id
                   LEFT JOIN enrollment_balance b ON b.enrollment_id = e.id
                   WHERE ($1::text IS NULL OR $1 <% p.full_name OR p.full_name ILIKE '%' || $1 || '%' OR p.phone LIKE $1 || '%')
                     AND ($2::text IS NULL OR c.vehicle_kind = $2)
                     AND ($3::boolean IS NULL OR (e.id IS NOT NULL) = $3)
                     AND ($4::bigint IS NULL OR ln.id = $4)`,
    orderSql: 'ORDER BY p.full_name',
    params: [search, vehicleKind, hasCourse ?? null, learnerId ?? null],
    page,
    pageSize: pageSize ?? 15,
  });
}

export async function setPreferredInstructor(learnerId, instructorId) {
  const ctx = await loadLearner(pool, learnerId);
  if (instructorId != null) {
    const { rows: inst } = await pool.query(
      'SELECT id, gender, active, vehicle_kinds FROM instructor WHERE id = $1',
      [instructorId]
    );
    const chosen = inst[0];
    if (!chosen || !chosen.active) throw notFound('Instructor');
    if (ctx.vehicle_kind && !chosen.vehicle_kinds.includes(ctx.vehicle_kind)) {
      throw badRequest(`That instructor does not teach on a ${ctx.vehicle_kind.toLowerCase()}.`);
    }
    if (ctx.wants_woman_instructor && chosen.gender !== 'F') {
      throw badRequest('This learner asked for a woman instructor.');
    }
  }
  const { rows } = await query(
    'UPDATE learner SET preferred_instructor_id = $2 WHERE id = $1 RETURNING id, preferred_instructor_id',
    [learnerId, instructorId]
  );
  return rows[0];
}

export async function learnerLessons(learnerId, { status = null, kind = null, page, pageSize } = {}) {
  const ctx = await loadLearner(pool, learnerId);
  const result = await queryPaginated({
    selectSql: `SELECT l.id, l.kind, l.status, l.starts_at, l.ends_at, l.pickup, l.price_paise, l.counts_against_course,
                       ip.full_name AS instructor_name, v.code AS vehicle_code`,
    fromWhereSql: `FROM lesson l
                   JOIN instructor i ON i.id = l.instructor_id
                   JOIN person ip ON ip.id = i.person_id
                   JOIN vehicle v ON v.id = l.vehicle_id
                   WHERE l.learner_id = $1
                     AND ($2::text IS NULL OR l.status = $2)
                     AND ($3::text IS NULL OR l.kind = $3)`,
    orderSql: 'ORDER BY l.starts_at DESC',
    params: [learnerId, status, kind],
    page,
    pageSize: pageSize ?? 10,
  });
  const lessons = page ? result.items : result;
  return {
    learner: { id: ctx.id, name: ctx.full_name, course: ctx.course_name },
    balance: { included: ctx.lessons_included, used: ctx.used, booked: ctx.booked, leftToBook: ctx.left_to_book },
    lessons,
    ...(page ? { pagination: { page: result.page, pageSize: result.pageSize, total: result.total, totalPages: result.totalPages } } : {}),
  };
}

export async function listInstructors() {
  const { rows } = await query(
    `SELECT i.id, p.full_name AS name, i.gender, i.vehicle_kinds, i.hourly_rate_paise
     FROM instructor i JOIN person p ON p.id = i.person_id WHERE i.active ORDER BY p.full_name`
  );
  return rows;
}

// ---------------------------------------------------------------- jobs

// From 7 PM, queue a reminder for every lesson tomorrow (in the learner's language).
export async function queueReminders({ force = false } = {}) {
  if (!force && hourIST() < 19) return 0;
  const tomorrow = addDays(todayIST(), 1);
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `UPDATE lesson l SET reminded_at = now()
       FROM learner ln, person p, instructor i, person ip, vehicle v
       WHERE l.status = 'BOOKED' AND l.reminded_at IS NULL AND l.kind <> 'TEST_DAY'
         AND (l.starts_at AT TIME ZONE 'Asia/Kolkata')::date = $1::date
         AND ln.id = l.learner_id AND p.id = ln.person_id
         AND i.id = l.instructor_id AND ip.id = i.person_id AND v.id = l.vehicle_id
       RETURNING l.starts_at, l.pickup, p.phone, p.preferred_lang, ip.full_name AS instructor_name, v.code AS vehicle_code`,
      [tomorrow]
    );
    await queueMessages(
      db,
      rows.map((r) => ({ phone: r.phone, lang: r.preferred_lang, template: 'lesson_reminder', body: reminderText(r.preferred_lang, r) }))
    );
    return rows.length;
  });
}

import { query, withTransaction } from '../../db.js';
import { badRequest, conflict, notFound } from '../../errors.js';
import { queueMessage, queueMessages } from '../../notify.js';
import { paginateArray } from '../../pagination.js';
import { getSetting } from '../../settings.js';
import { fmtDate, fmtTime } from '../../time.js';
import { bookLesson, usualResources } from '../scheduling/service.js';

const EXPIRY_TEXT = {
  en: (d) => `FirstGear: Your learner's licence expires on ${d} and your driving test is not booked yet. Please call us to book it.`,
  mr: (d) => `फर्स्टगियर: तुमचे लर्निंग लायसन्स ${d} रोजी संपत आहे. ड्रायव्हिंग टेस्ट अजून बुक झालेली नाही. कृपया आम्हाला कॉल करा.`,
  hi: (d) => `फर्स्टगियर: आपका लर्निंग लाइसेंस ${d} को खत्म हो रहा है। ड्राइविंग टेस्ट अभी बुक नहीं हुआ है। कृपया हमें कॉल करें।`,
};
const TODAY_IST = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;

// Kanban board of every learner's licence stage, with expiry alerts on top.
export async function board({ q = null, stage = null, classCode = null, expiringOnly = false, page, pageSize } = {}) {
  const search = q?.trim() || null;
  const { rows } = await query(
    `SELECT c.*, p.full_name, p.phone, co.name AS course_name,
            (c.ll_valid_till - ${TODAY_IST}) AS days_to_expiry,
            (c.dl_eligible_on - ${TODAY_IST}) AS days_to_eligible,
            nt.id AS next_test_id, nt.slot_at AS next_test_at, nt.attempt_no AS next_attempt, nv.code AS next_test_vehicle,
            lt.id AS last_test_id, lt.result AS last_result, lt.slot_at AS last_test_at, lt.failed_items AS last_failed_items,
            pt.id AS pending_test_id, pt.slot_at AS pending_test_at
     FROM licence_case c
     JOIN learner ln ON ln.id = c.learner_id
     JOIN person p ON p.id = ln.person_id
     LEFT JOIN enrollment e ON e.learner_id = ln.id AND e.status = 'ACTIVE'
     LEFT JOIN course co ON co.id = e.course_id
     LEFT JOIN LATERAL (SELECT * FROM test_booking t WHERE t.licence_case_id = c.id AND t.result IS NULL AND t.slot_at > now()
                        ORDER BY t.slot_at LIMIT 1) nt ON true
     LEFT JOIN vehicle nv ON nv.id = nt.vehicle_id
     LEFT JOIN LATERAL (SELECT * FROM test_booking t WHERE t.licence_case_id = c.id AND t.result IS NOT NULL
                        ORDER BY t.slot_at DESC LIMIT 1) lt ON true
     LEFT JOIN LATERAL (SELECT * FROM test_booking t WHERE t.licence_case_id = c.id AND t.result IS NULL AND t.slot_at <= now()
                        ORDER BY t.slot_at DESC LIMIT 1) pt ON true
     WHERE ($1::text IS NULL OR $1 <% p.full_name OR p.full_name ILIKE '%' || $1 || '%' OR p.phone LIKE $1 || '%')
       AND ($2::text IS NULL OR c.stage = $2)
       AND ($3::text IS NULL OR c.class = $3)
     ORDER BY c.ll_valid_till NULLS LAST, p.full_name`,
    [search, stage, classCode]
  );
  const alerts = rows
    .filter((c) => c.days_to_expiry != null && c.days_to_expiry <= 30 && c.stage !== 'DL_PASSED' && !c.next_test_id)
    .map((c) => ({ caseId: c.id, learner: c.full_name, daysToExpiry: c.days_to_expiry, llValidTill: c.ll_valid_till }));

  const filtered = expiringOnly
    ? rows.filter((c) => c.days_to_expiry != null && c.days_to_expiry <= 30 && c.stage !== 'DL_PASSED')
    : rows;

  if (!page) return { cases: filtered, alerts };
  const paged = paginateArray(filtered, page, pageSize ?? 20);
  return {
    cases: paged.items,
    alerts,
    pagination: { page: paged.page, pageSize: paged.pageSize, total: paged.total, totalPages: paged.totalPages },
  };
}

export async function createCase(learnerId, licenceClass) {
  const { rows } = await query(
    'INSERT INTO licence_case (learner_id, class) VALUES ($1, $2) RETURNING *',
    [learnerId, licenceClass]
  );
  return rows[0];
}

// Record LL application / issue. If the printed "valid till" date is not given,
// assume 6 months from issue.
export async function updateCase(caseId, input) {
  const { rows } = await query(
    `UPDATE licence_case SET
       stage = COALESCE($2, stage),
       ll_test_on = COALESCE($3, ll_test_on),
       ll_number = COALESCE($4, ll_number),
       ll_issued_on = COALESCE($5, ll_issued_on),
       ll_valid_till = COALESCE($6, ll_valid_till,
                                ($5::date + INTERVAL '6 months' - INTERVAL '1 day')::date)
     WHERE id = $1 RETURNING *`,
    [caseId, input.stage ?? null, input.llTestOn ?? null, input.llNumber ?? null, input.llIssuedOn ?? null, input.llValidTill ?? null]
  );
  if (!rows.length) throw notFound('Licence case');
  return rows[0];
}

// Books the RTO driving test. The database trigger enforces the 30-day,
// expiry and 7-day retest rules; then the car the learner practised in is
// reserved for 3 hours (pick-up, reporting, test) through the normal booking
// engine, so it cannot be double-booked either.
export async function bookTest(caseId, { slotAt }) {
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `SELECT c.*, p.phone, p.full_name FROM licence_case c JOIN learner ln ON ln.id = c.learner_id
       JOIN person p ON p.id = ln.person_id WHERE c.id = $1 FOR UPDATE OF c`,
      [caseId]
    );
    const c = rows[0];
    if (!c) throw notFound('Licence case');
    if (c.stage === 'DL_PASSED') throw badRequest('This learner has already passed.');
    if (c.stage === 'DL_TEST_BOOKED') throw badRequest('A test is already booked. Record its result first.');

    const { rows: n } = await db.query('SELECT count(*)::int AS n FROM test_booking WHERE licence_case_id = $1', [caseId]);
    const usual = await usualResources(db, c.learner_id);
    const { rows: tb } = await db.query(
      'INSERT INTO test_booking (licence_case_id, slot_at, attempt_no, vehicle_id) VALUES ($1, $2, $3, $4) RETURNING *',
      [caseId, slotAt, n[0].n + 1, usual.vehicle_id]
    );
    const test = tb[0];

    const lessonStart = new Date(new Date(slotAt).getTime() - 60 * 60_000);
    let booked;
    try {
      booked = await bookLesson(
        { learnerId: c.learner_id, startsAt: lessonStart.toISOString(), kind: 'TEST_DAY', durationMinutes: 180,
          vehicleId: usual.vehicle_id ?? undefined, allowDark: true, bookedBy: 'STAFF' },
        db
      );
    } catch (err) {
      if (err.code === '23P01') throw conflict('The car this learner practised in is busy at that time. Pick another test time.');
      throw err;
    }
    await db.query('UPDATE test_booking SET lesson_id = $2, vehicle_id = $3 WHERE id = $1', [test.id, booked.lesson.id, booked.lesson.vehicle_id]);
    await db.query(`UPDATE licence_case SET stage = 'DL_TEST_BOOKED' WHERE id = $1`, [caseId]);
    await queueMessage(db, {
      phone: c.phone,
      template: 'test_day',
      body: `FirstGear: Driving test on ${fmtDate(slotAt)} at ${fmtTime(slotAt)}. ${booked.lesson.vehicle_code}, the car you practised in, will be ready at ${fmtTime(lessonStart)}. Carry your LL and ID.`,
    });
    return { test: { ...test, lesson_id: booked.lesson.id }, vehicle: booked.lesson.vehicle_code, instructor: booked.lesson.instructor_name };
  });
}

export async function recordResult(testId, { result, failedItems }) {
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `UPDATE test_booking SET result = $2, failed_items = $3 WHERE id = $1 AND result IS NULL RETURNING *`,
      [testId, result, failedItems?.length ? failedItems : null]
    );
    const test = rows[0];
    if (!test) throw badRequest('Test not found or result already recorded.');
    const { rows: cr } = await db.query(
      `SELECT c.*, p.phone FROM licence_case c JOIN learner ln ON ln.id = c.learner_id JOIN person p ON p.id = ln.person_id WHERE c.id = $1`,
      [test.licence_case_id]
    );
    const c = cr[0];
    if (test.lesson_id) await db.query(`UPDATE lesson SET status = 'DONE' WHERE id = $1 AND status = 'BOOKED'`, [test.lesson_id]);

    if (result === 'PASS') {
      await db.query(`UPDATE licence_case SET stage = 'DL_PASSED' WHERE id = $1`, [c.id]);
      const reviewLink = await getSetting('review_link', '');
      await queueMessage(db, {
        phone: c.phone,
        template: 'passed',
        body: `Congratulations from FirstGear! Please rate us: ${reviewLink} . 10% off our next course for you or your family.`,
      });
      return { stage: 'DL_PASSED' };
    }
    if (result === 'FAIL') {
      await db.query(`UPDATE licence_case SET stage = 'DL_FAILED' WHERE id = $1`, [c.id]);
      const retestFrom = new Date(test.slot_at.getTime() + 7 * 24 * 3600 * 1000);
      const lastDay = new Date(`${c.ll_valid_till}T23:59:00+05:30`);
      const items = failedItems?.length ? failedItems.join(', ') : 'the items the examiner marked';
      await queueMessage(db, {
        phone: c.phone,
        template: 'failed',
        body: `FirstGear: Don't worry, many pass on the second try. We will practise ${items} with you. Earliest retest: ${fmtDate(retestFrom)}.`,
      });
      return { stage: 'DL_FAILED', retestFrom, retestPossible: retestFrom <= lastDay };
    }
    await db.query(`UPDATE licence_case SET stage = 'LL_ISSUED' WHERE id = $1`, [c.id]);
    return { stage: 'LL_ISSUED' };
  });
}

// No learner's licence should run out unnoticed: remind weekly in the last 30 days.
export async function sendExpiryAlerts() {
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `UPDATE licence_case c SET last_alert_at = now()
       FROM learner ln, person p
       WHERE ln.id = c.learner_id AND p.id = ln.person_id
         AND c.ll_valid_till - ${TODAY_IST} BETWEEN 0 AND 30
         AND c.stage IN ('LL_ISSUED', 'DL_FAILED')
         AND (c.last_alert_at IS NULL OR c.last_alert_at < now() - INTERVAL '7 days')
         AND NOT EXISTS (SELECT 1 FROM test_booking t WHERE t.licence_case_id = c.id AND t.result IS NULL AND t.slot_at > now())
       RETURNING c.ll_valid_till, p.phone, p.preferred_lang`
    );
    await queueMessages(
      db,
      rows.map((r) => {
        const lang = EXPIRY_TEXT[r.preferred_lang] ? r.preferred_lang : 'en';
        return { phone: r.phone, lang, template: 'll_expiry', body: EXPIRY_TEXT[lang](fmtDate(`${r.ll_valid_till}T12:00:00+05:30`)) };
      })
    );
    return rows.length;
  });
}

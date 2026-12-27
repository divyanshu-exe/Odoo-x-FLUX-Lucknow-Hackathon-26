import crypto from 'node:crypto';
import { query, withTransaction } from '../../db.js';
import { badRequest, conflict, notFound } from '../../errors.js';
import { queueMessage } from '../../notify.js';
import { queryPaginated } from '../../pagination.js';
import { todayIST } from '../../time.js';
import { bookLesson } from '../scheduling/service.js';
import { createCourseInvoice } from './billing.js';

const ACK = {
  en: (id) => `FirstGear: Thanks for contacting us! We will call you back within 30 minutes. Ref E-${id}`,
  mr: (id) => `फर्स्टगियर: संपर्क केल्याबद्दल धन्यवाद! आम्ही ३० मिनिटांत तुम्हाला परत कॉल करू. संदर्भ E-${id}`,
  hi: (id) => `फर्स्टगियर: संपर्क करने के लिए धन्यवाद! हम 30 मिनट में आपको वापस कॉल करेंगे। संदर्भ E-${id}`,
};

const WELCOME = {
  en: (name, course) => `FirstGear: Welcome, ${name}! You are enrolled in ${course}. Book your first lesson with us anytime.`,
  mr: (name, course) => `फर्स्टगियर: स्वागत आहे, ${name}! तुमची ${course} साठी नोंदणी झाली आहे. तुमचा पहिला धडा कधीही बुक करा.`,
  hi: (name, course) => `फर्स्टगियर: स्वागत है, ${name}! आपका ${course} में नामांकन हो गया है। अपनी पहली क्लास कभी भी बुक करें।`,
};

// ------------------------------------------------------------ eligibility

function addYears(ymd, years) {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y + years, m - 1, d));
  return date.toISOString().slice(0, 10);
}

function ageOn(dob, onDate) {
  const [by, bm, bd] = dob.split('-').map(Number);
  const [y, m, d] = onDate.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

// Motor Vehicles Act: 18 for cars and for scooters above 50 cc (all ours are).
// 40+ needs a medical certificate (Form 1A) and cannot use the faceless LL test.
export function eligibility(dob, onDate = todayIST()) {
  const age = ageOn(dob, onDate);
  return {
    age,
    eligibleNow: age >= 18,
    llEligibleFrom: addYears(dob, 18),
    needsGuardian: age < 18,
    needsMedicalCertificate: age >= 40,
    facelessLlPossible: age < 40,
  };
}

// ------------------------------------------------------------ enquiries

// Same phone = same person, so a returning caller is recognised and nobody retypes details.
async function upsertPerson(db, { fullName, phone, lang }) {
  const { rows } = await db.query(
    `INSERT INTO person (full_name, phone, preferred_lang) VALUES ($1, $2, $3)
     ON CONFLICT (phone) DO UPDATE
       SET full_name = CASE WHEN person.full_name LIKE 'Caller %' THEN EXCLUDED.full_name ELSE person.full_name END
     RETURNING id`,
    [fullName, phone, lang]
  );
  return rows[0].id;
}

export async function createEnquiry(input) {
  return withTransaction(async (db) => {
    const personId = await upsertPerson(db, input);
    const followUpMinutes = input.source === 'MISSED_CALL' ? 30 : 120;
    const { rows } = await db.query(
      `INSERT INTO enquiry (person_id, source, vehicle_wanted, has_ll, ll_number, preferred_time, pickup_needed,
                            wants_woman_instructor, notes, next_followup_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + make_interval(mins => $10::int))
       RETURNING *`,
      [personId, input.source, input.vehicleWanted ?? null, input.hasLl, input.llNumber || null, input.preferredTime ?? null,
       input.pickupNeeded, input.wantsWomanInstructor, input.notes || null, followUpMinutes]
    );
    const lang = input.lang ?? 'en';
    await queueMessage(db, { phone: input.phone, lang, template: 'enquiry_ack', body: ACK[lang](rows[0].id) });
    return rows[0];
  });
}

export async function listEnquiries({ status, stageGroup, overdueOnly, source, vehicleWanted, q, page, pageSize }) {
  const search = q?.trim() || null;
  return queryPaginated({
    selectSql: `SELECT e.*, p.full_name, p.phone,
                       CASE WHEN e.status = 'TRIAL_BOOKED' AND t.status = 'DONE' THEN 'TRIAL_DONE' ELSE e.status END AS stage,
                       t.starts_at AS trial_at, t.status AS trial_status,
                       (e.status IN ('NEW', 'CONTACTED') AND e.next_followup_at < now()) AS overdue`,
    fromWhereSql: `FROM enquiry e
                   JOIN person p ON p.id = e.person_id
                   LEFT JOIN LATERAL (
                     SELECT l.status, l.starts_at FROM learner ln JOIN lesson l ON l.learner_id = ln.id AND l.kind = 'TRIAL'
                     WHERE ln.person_id = e.person_id ORDER BY l.starts_at DESC LIMIT 1
                   ) t ON true
                   WHERE ($1::text IS NULL OR e.status = $1)
                     AND ($2::text IS NULL
                          OR ($2 = 'OPEN' AND e.status NOT IN ('ENROLLED', 'LOST'))
                          OR ($2 = 'CLOSED' AND e.status IN ('ENROLLED', 'LOST')))
                     AND (NOT $3 OR (e.status IN ('NEW', 'CONTACTED') AND e.next_followup_at < now()))
                     AND ($4::text IS NULL OR e.source = $4)
                     AND ($5::text IS NULL OR e.vehicle_wanted = $5)
                     AND ($6::text IS NULL OR $6 <% p.full_name OR p.full_name ILIKE '%' || $6 || '%' OR p.phone LIKE $6 || '%')`,
    orderSql: 'ORDER BY overdue DESC, e.next_followup_at',
    params: [status ?? null, stageGroup ?? null, Boolean(overdueOnly), source ?? null, vehicleWanted ?? null, search],
    page,
    pageSize: pageSize ?? 15,
  });
}

export async function getEnquiry(enquiryId) {
  const { rows } = await query(
    `SELECT e.*, p.full_name, p.phone,
            CASE WHEN e.status = 'TRIAL_BOOKED' AND t.status = 'DONE' THEN 'TRIAL_DONE' ELSE e.status END AS stage
     FROM enquiry e
     JOIN person p ON p.id = e.person_id
     LEFT JOIN LATERAL (
       SELECT l.status FROM learner ln JOIN lesson l ON l.learner_id = ln.id AND l.kind = 'TRIAL'
       WHERE ln.person_id = e.person_id ORDER BY l.starts_at DESC LIMIT 1
     ) t ON true
     WHERE e.id = $1`,
    [enquiryId]
  );
  if (!rows.length) throw notFound('Enquiry');
  return rows[0];
}

export async function updateEnquiry(enquiryId, input) {
  const { rows } = await query(
    `UPDATE enquiry SET
       status = COALESCE($2, status),
       lost_reason = COALESCE($3, lost_reason),
       next_followup_at = COALESCE($4::timestamptz, next_followup_at),
       notes = COALESCE($5, notes),
       vehicle_wanted = COALESCE($6, vehicle_wanted)
     WHERE id = $1 RETURNING *`,
    [enquiryId, input.status ?? null, input.lostReason ?? null, input.nextFollowupAt ?? null, input.notes ?? null, input.vehicleWanted ?? null]
  );
  if (!rows.length) throw notFound('Enquiry');
  return rows[0];
}

async function ensureLearner(db, personId, wantsWomanInstructor) {
  const { rows } = await db.query(
    `INSERT INTO learner (person_id, wants_woman_instructor) VALUES ($1, $2)
     ON CONFLICT (person_id) DO UPDATE SET wants_woman_instructor = learner.wants_woman_instructor OR EXCLUDED.wants_woman_instructor
     RETURNING id`,
    [personId, wantsWomanInstructor]
  );
  return rows[0].id;
}

// A trial is a normal lesson (kind TRIAL) for a person who is not enrolled yet.
export async function bookTrial(enquiryId, { startsAt, pickup }) {
  return withTransaction(async (db) => {
    const { rows } = await db.query('SELECT * FROM enquiry WHERE id = $1 FOR UPDATE', [enquiryId]);
    const enq = rows[0];
    if (!enq) throw notFound('Enquiry');
    if (!enq.vehicle_wanted) throw badRequest('Set car or scooter on the enquiry first.');
    if (['ENROLLED', 'LOST'].includes(enq.status)) throw badRequest(`This enquiry is already ${enq.status.toLowerCase()}.`);
    const learnerId = await ensureLearner(db, enq.person_id, enq.wants_woman_instructor);
    const result = await bookLesson({ learnerId, startsAt, pickup, kind: 'TRIAL', vehicleKind: enq.vehicle_wanted }, db);
    await db.query(`UPDATE enquiry SET status = 'TRIAL_BOOKED', next_followup_at = $2 WHERE id = $1`, [enquiryId, result.lesson.ends_at]);
    return result;
  });
}

// ------------------------------------------------------------ enrolment

// One transaction: person details, learner, enrolment, guardian, consent,
// signed form (with SHA-256 of what was signed), invoice and instalments.
export async function enrol(input, userAgent) {
  return withTransaction(async (db) => {
    const { rows: enqRows } = await db.query(
      `SELECT e.*, p.full_name, p.phone, p.preferred_lang FROM enquiry e JOIN person p ON p.id = e.person_id WHERE e.id = $1 FOR UPDATE OF e`,
      [input.enquiryId]
    );
    const enq = enqRows[0];
    if (!enq) throw notFound('Enquiry');
    if (enq.status === 'ENROLLED') throw conflict('This enquiry is already enrolled.');

    const { rows: courseRows } = await db.query('SELECT * FROM course WHERE code = $1', [input.courseCode]);
    const course = courseRows[0];
    if (!course) throw notFound('Course');

    const elig = eligibility(input.dob);
    if (elig.needsGuardian && !input.guardian) throw badRequest('The learner is under 18: add a parent or guardian.');
    if (course.priced_per_lesson && !input.dlNumber) throw badRequest('Refresher lessons are for licence holders: enter the driving licence number.');

    await db.query('UPDATE person SET dob = $2, gender = $3, address = $4 WHERE id = $1', [enq.person_id, input.dob, input.gender, input.address]);
    const learnerId = await ensureLearner(db, enq.person_id, input.wantsWomanInstructor || enq.wants_woman_instructor);
    await db.query('UPDATE learner SET wants_woman_instructor = $2, parent_can_view = $3 WHERE id = $1', [learnerId, input.wantsWomanInstructor || enq.wants_woman_instructor, input.parentCanView]);

    const { rows: enrRows } = await db.query(
      `INSERT INTO enrollment (learner_id, course_id, price_snapshot_paise, lessons_included) VALUES ($1, $2, $3, $4) RETURNING *`,
      [learnerId, course.id, course.price_paise, course.lessons_included]
    );
    const enrollment = enrRows[0];

    if (input.guardian) {
      const { rows: g } = await db.query(
        `INSERT INTO person (full_name, phone) VALUES ($1, $2) ON CONFLICT (phone) DO UPDATE SET phone = EXCLUDED.phone RETURNING id`,
        [input.guardian.fullName, input.guardian.phone]
      );
      await db.query(
        'INSERT INTO guardian (learner_id, person_id, relation) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [learnerId, g[0].id, input.guardian.relation]
      );
    }

    await db.query(`INSERT INTO consent (person_id, purpose, method) VALUES ($1, 'ENROLMENT', 'SIGNATURE')`, [enq.person_id]);
    if (input.parentCanView) {
      await db.query(`INSERT INTO consent (person_id, purpose, method) VALUES ($1, 'PARENT_VIEW', 'SIGNATURE')`, [enq.person_id]);
    }

    const form = {
      learner: { name: enq.full_name, phone: enq.phone, dob: input.dob, address: input.address },
      course: { code: course.code, name: course.name, pricePaise: course.price_paise },
      parentCanView: input.parentCanView,
      termsVersion: '2026-12',
      signedAt: new Date().toISOString(),
    };
    const sha256 = crypto.createHash('sha256').update(JSON.stringify(form)).digest('hex');
    await db.query(
      'INSERT INTO signed_form (enrollment_id, form_json, form_sha256, signature_png, user_agent) VALUES ($1, $2, $3, $4, $5)',
      [enrollment.id, form, sha256, input.signaturePng, userAgent?.slice(0, 300) ?? null]
    );

    const invoice = await createCourseInvoice(db, enrollment.id);
    await db.query(`UPDATE enquiry SET status = 'ENROLLED' WHERE id = $1`, [enq.id]);
    const lang = WELCOME[enq.preferred_lang] ? enq.preferred_lang : 'en';
    const firstName = enq.full_name.split(' ')[0];
    await queueMessage(db, {
      phone: enq.phone,
      lang,
      template: 'welcome',
      body: WELCOME[lang](firstName, course.name),
    });

    return { learnerId, enrollmentId: enrollment.id, invoiceId: invoice?.id ?? null, formSha256: sha256, eligibility: elig };
  });
}

// ------------------------------------------------------------ learners

// Fuzzy search: "Arav" finds "Aarav" (pg_trgm word similarity), or by phone.
export async function searchLearners(opts) {
  const { q = '', dueOnly = false, courseCode = null, page, pageSize } =
    typeof opts === 'string' ? { q: opts } : opts ?? {};
  const search = q?.trim() || null;
  const digits = search ? search.replace(/\D/g, '') : '';
  return queryPaginated({
    selectSql: `SELECT ln.id, p.full_name, p.phone, c.name AS course_name, c.code AS course_code, b.used, b.lessons_included,
                       COALESCE((SELECT sum(due_paise) FROM invoice_balance ib WHERE ib.learner_id = ln.id), 0)::int AS due_paise,
                       CASE WHEN $1::text IS NULL THEN 0 ELSE word_similarity($1, p.full_name) END AS score`,
    fromWhereSql: `FROM learner ln
                   JOIN person p ON p.id = ln.person_id
                   LEFT JOIN LATERAL (
                     SELECT * FROM enrollment WHERE learner_id = ln.id AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1
                   ) e ON true
                   LEFT JOIN course c ON c.id = e.course_id
                   LEFT JOIN enrollment_balance b ON b.enrollment_id = e.id
                   WHERE ($1::text IS NULL OR $1 <% p.full_name OR p.full_name ILIKE '%' || $1 || '%' OR ($2 <> '' AND p.phone LIKE $2 || '%'))
                     AND ($3::text IS NULL OR c.code = $3)
                     AND (NOT $4 OR COALESCE((SELECT sum(due_paise) FROM invoice_balance ib WHERE ib.learner_id = ln.id), 0) > 0)`,
    orderSql: 'ORDER BY score DESC, p.full_name',
    params: [search, digits, courseCode, Boolean(dueOnly)],
    page,
    pageSize: pageSize ?? 15,
  });
}

export async function learnerProfile(learnerId) {
  const { rows } = await query(
    `SELECT ln.id, ln.wants_woman_instructor, ln.parent_can_view, p.full_name, p.phone, p.dob, p.gender, p.address, p.preferred_lang,
            c.name AS course_name, c.code AS course_code, b.lessons_included, b.used, b.booked, b.left_to_book
     FROM learner ln
     JOIN person p ON p.id = ln.person_id
     LEFT JOIN enrollment e ON e.learner_id = ln.id AND e.status = 'ACTIVE'
     LEFT JOIN course c ON c.id = e.course_id
     LEFT JOIN enrollment_balance b ON b.enrollment_id = e.id
     WHERE ln.id = $1`,
    [learnerId]
  );
  if (!rows.length) throw notFound('Learner');
  const guardians = await query(
    `SELECT g.relation, g.is_payer, p.full_name, p.phone FROM guardian g JOIN person p ON p.id = g.person_id WHERE g.learner_id = $1`,
    [learnerId]
  );
  const profile = rows[0];
  return { ...profile, guardians: guardians.rows, eligibility: profile.dob ? eligibility(profile.dob) : null };
}

// Everything that happened with this learner, newest first.
export async function learnerHistory(learnerId, { type = null, page, pageSize } = {}) {
  const unionSql = `
    SELECT * FROM (
      SELECT 'ENQUIRY' AS type, e.created_at AS at, 'Enquiry via ' || lower(replace(e.source, '_', ' ')) AS text
        FROM enquiry e JOIN learner ln ON ln.person_id = e.person_id WHERE ln.id = $1
      UNION ALL
      SELECT 'ENROLLED', en.created_at, 'Enrolled in ' || c.name
        FROM enrollment en JOIN course c ON c.id = en.course_id WHERE en.learner_id = $1
      UNION ALL
      SELECT 'LESSON', l.starts_at,
             initcap(replace(lower(l.kind), '_', ' ')) || ' lesson ' || replace(lower(l.status), '_', ' ') || ' with ' || ip.full_name || ' (' || v.code || ')'
        FROM lesson l JOIN instructor i ON i.id = l.instructor_id JOIN person ip ON ip.id = i.person_id JOIN vehicle v ON v.id = l.vehicle_id
        WHERE l.learner_id = $1
      UNION ALL
      SELECT 'INVOICE', i.issued_at, 'Invoice ' || i.number || ' for ₹' || to_char(i.total_paise / 100.0, 'FM99,99,990.00')
        FROM invoice i WHERE i.learner_id = $1
      UNION ALL
      SELECT 'PAYMENT', p.received_at, '₹' || to_char(p.amount_paise / 100.0, 'FM99,99,990.00') || ' paid by ' || p.mode
        FROM payment p WHERE p.learner_id = $1
    ) _hist
    WHERE ($2::text IS NULL OR type = $2)
  `;
  if (!page) {
    const { rows } = await query(`${unionSql} ORDER BY at DESC LIMIT 100`, [learnerId, type]);
    return rows;
  }
  return queryPaginated({
    selectSql: 'SELECT type, at, text',
    fromWhereSql: `FROM (${unionSql}) _h`,
    orderSql: 'ORDER BY at DESC',
    params: [learnerId, type],
    page,
    pageSize: pageSize ?? 15,
  });
}

export async function listCourses() {
  const { rows } = await query('SELECT * FROM course ORDER BY price_paise DESC');
  return rows;
}

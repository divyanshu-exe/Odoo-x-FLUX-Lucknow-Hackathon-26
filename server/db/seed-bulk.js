// Usage:
//   npm run db:seed-bulk            (seeds 500 entities of each type on top of demo data)
//   node db/seed-bulk.js --count=500
// Safe to run multiple times (idempotent phone/code/challan/username prefixes).
import 'dotenv/config';
import crypto from 'node:crypto';
import { pool, withTransaction } from '../src/db.js';
import { hashPassword } from '../src/modules/rbac/password.js';
import { financialYear, splitGst } from '../src/modules/enrolment/gst.js';
import { addDays, istDateTime, todayIST } from '../src/time.js';

const argCount = process.argv.find((a) => a.startsWith('--count='));
const COUNT = Math.max(1, Number(argCount ? argCount.split('=')[1] : 500));

const FIRST_NAMES = [
  'Aarav', 'Aditi', 'Akash', 'Ananya', 'Arjun', 'Atharva', 'Bhavna', 'Chetan', 'Devika', 'Divya',
  'Gaurav', 'Harsh', 'Ishita', 'Jishan', 'Kabir', 'Kiran', 'Komal', 'Manish', 'Meera', 'Mohit',
  'Neha', 'Nikhil', 'Omkar', 'Pallavi', 'Pooja', 'Pranav', 'Prateek', 'Priya', 'Rahul', 'Rhea',
  'Rohan', 'Rohit', 'Sagar', 'Sakshi', 'Sanika', 'Shruti', 'Siddharth', 'Sneha', 'Sunita', 'Tanvi',
  'Utkarsh', 'Vaishnavi', 'Varun', 'Vikram', 'Vivek', 'Yash', 'Zoya',
];
const LAST_NAMES = [
  'Kulkarni', 'Deshmukh', 'Joshi', 'Patil', 'Shinde', 'Pawar', 'Jadhav', 'Gaikwad', 'More', 'Bhosale',
  'Nair', 'Sharma', 'Gupta', 'Iyer', 'Rao', 'Kale', 'Mehta', 'Shaikh', 'Qureshi', 'Gaur',
  'Malik', 'Singh', 'Chavan', 'Kadam', 'Sawant', 'Gokhale', 'Apte', 'Phadke', 'Oak', 'Bapat',
];

const AREAS = [
  ['Kothrud', 18.5074, 73.8077],
  ['Baner', 18.559, 73.7868],
  ['Viman Nagar', 18.5679, 73.9143],
  ['Hadapsar', 18.5089, 73.926],
  ['Aundh', 18.558, 73.8075],
  ['Deccan', 18.5167, 73.8415],
  ['Kalyani Nagar', 18.5463, 73.9033],
  ['Wakad', 18.5975, 73.77],
  ['Katraj', 18.4575, 73.8677],
  ['Shivajinagar', 18.5308, 73.8475],
];

const pick = (arr, i) => arr[i % arr.length];

async function main() {
  const today = todayIST();
  const pwHash = hashPassword('learner123');
  const dummyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  await withTransaction(async (db) => {
    const { rows: courseRows } = await db.query('SELECT * FROM course ORDER BY id');
    if (!courseRows.length) throw new Error('Run `npm run db:reset` first so courses, skills, and questions exist.');
    const coursesByCode = Object.fromEntries(courseRows.map((c) => [c.code, c]));

    const { rows: carSkills } = await db.query(`SELECT id FROM skill WHERE vehicle_kind = 'CAR' ORDER BY sort_order`);
    const { rows: twSkills } = await db.query(`SELECT id FROM skill WHERE vehicle_kind = 'SCOOTER' ORDER BY sort_order`);
    const { rows: qRows } = await db.query('SELECT id FROM question ORDER BY id');
    const questionIds15 = qRows.slice(0, 15).map((q) => q.id);

    // 1. 500 Instructors (+ 500 people + 500 shifts; triggers create 500 INSTRUCTOR resources)
    const instPhones = [];
    const instNames = [];
    const instGenders = [];
    const instDobs = [];
    const instLangs = [];
    const instLats = [];
    const instLngs = [];
    const instAddrs = [];

    for (let i = 1; i <= COUNT; i++) {
      const [area, lat, lng] = pick(AREAS, i);
      instPhones.push(`7000${String(i).padStart(6, '0')}`);
      instNames.push(`${pick(FIRST_NAMES, i)} ${pick(LAST_NAMES, i * 3)} (Inst ${i})`);
      instGenders.push(i % 2 === 0 ? 'F' : 'M');
      instDobs.push(`19${78 + (i % 18)}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`);
      instLangs.push(pick(['en', 'mr', 'hi'], i));
      instLats.push(lat);
      instLngs.push(lng);
      instAddrs.push(`${i} Training Lane, ${area}, Pune`);
    }

    const { rows: instPersons } = await db.query(
      `INSERT INTO person (full_name, phone, gender, dob, preferred_lang, pickup_lat, pickup_lng, address)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::date[], $5::text[], $6::numeric[], $7::numeric[], $8::text[])
       ON CONFLICT (phone) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id, gender`,
      [instNames, instPhones, instGenders, instDobs, instLangs, instLats, instLngs, instAddrs]
    );

    const instPersonIds = instPersons.map((p) => p.id);
    const instKinds = instPersons.map((_, idx) => (idx % 3 === 2 ? ['SCOOTER'] : ['CAR', 'SCOOTER']));
    const instRates = instPersons.map((_, idx) => (260 + (idx % 5) * 20) * 100);

    const { rows: instructors } = await db.query(
      `INSERT INTO instructor (person_id, gender, vehicle_kinds, hourly_rate_paise)
       SELECT p_id, g, CASE WHEN k = 'S' THEN ARRAY['SCOOTER'] ELSE ARRAY['CAR', 'SCOOTER'] END, r
       FROM unnest($1::bigint[], $2::text[], $3::text[], $4::int[]) AS t(p_id, g, k, r)
       ON CONFLICT (person_id) DO UPDATE SET hourly_rate_paise = EXCLUDED.hourly_rate_paise
       RETURNING id, person_id`,
      [instPersonIds, instGenders, instKinds.map((k) => (k.length === 1 ? 'S' : 'CS')), instRates]
    );

    await db.query(
      `INSERT INTO instructor_shift (instructor_id, starts, ends)
       SELECT id, TIME '06:00', TIME '20:00'
       FROM unnest($1::bigint[]) AS id
       ON CONFLICT (instructor_id, starts) DO NOTHING`,
      [instructors.map((i) => i.id)]
    );

    // 2. 500 Vehicles (cars dual-control + scooters; triggers create 500 VEHICLE resources)
    const vCodes = [];
    const vRegs = [];
    const vKinds = [];
    const vDual = [];
    const vOdo = [];
    for (let i = 1; i <= COUNT; i++) {
      const isScooter = i % 3 === 0;
      vCodes.push(`${isScooter ? 'Bulk Scooter' : 'Bulk Car'} ${i}`);
      vRegs.push(`MH12FG${String(i).padStart(4, '0')}`);
      vKinds.push(isScooter ? 'SCOOTER' : 'CAR');
      vDual.push(!isScooter);
      vOdo.push(15000 + i * 75);
    }

    const { rows: vehicles } = await db.query(
      `INSERT INTO vehicle (code, reg_no, kind, dual_control, odometer_km)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::boolean[], $5::int[])
       ON CONFLICT (code) DO UPDATE SET odometer_km = EXCLUDED.odometer_km
       RETURNING id, code, kind, odometer_km`,
      [vCodes, vRegs, vKinds, vDual, vOdo]
    );

    // 3. Vehicle documents (2 per vehicle = 1,000 docs), services (500), fuel_log (500), daily_check (500), trips (500), incidents (500)
    const vehIds = vehicles.map((v) => v.id);
    const vehOdos = vehicles.map((v) => v.odometer_km);

    await db.query(
      `INSERT INTO vehicle_document (vehicle_id, kind, number, valid_till)
       SELECT v_id, doc_kind, 'DOC-' || v_id || '-' || doc_kind, $2::date
       FROM unnest($1::bigint[]) AS v_id
       CROSS JOIN (VALUES ('INSURANCE'), ('PUC')) AS d(doc_kind)
       ON CONFLICT (vehicle_id, kind) DO NOTHING`,
      [vehIds, addDays(today, 240)]
    );

    await db.query(
      `INSERT INTO vehicle_service (vehicle_id, done_on, odometer_km, work, cost_paise, next_due_km, next_due_on)
       SELECT v_id, $3::date, GREATEST(0, odo - 1500), 'Periodic 10k km service & dual-brake check', 420000, odo + 8500, $4::date
       FROM unnest($1::bigint[], $2::int[]) AS t(v_id, odo)`,
      [vehIds, vehOdos, addDays(today, -30), addDays(today, 150)]
    );

    await db.query(
      `INSERT INTO fuel_log (vehicle_id, filled_at, litres, amount_paise, odometer_km)
       SELECT v_id, now() - make_interval(days => (idx::int % 30) + 1), 22.5, 235000, odo
       FROM unnest($1::bigint[], $2::int[]) WITH ORDINALITY AS t(v_id, odo, idx)`,
      [vehIds, vehOdos]
    );

    await db.query(
      `INSERT INTO daily_check (vehicle_id, instructor_id, checked_at, starts_ok, dual_brake_ok, lights_ok, tyres_ok, notes)
       SELECT v_id, i_id, now() - INTERVAL '2 hours', true, true, true, true, 'Bulk pre-shift check OK'
       FROM unnest($1::bigint[], $2::bigint[]) AS t(v_id, i_id)`,
      [vehIds, instructors.map((i) => i.id)]
    );

    await db.query(
      `INSERT INTO vehicle_usage (vehicle_id, driver_person_id, purpose, out_at, in_at)
       SELECT v_id, p_id, (ARRAY['GARAGE','FUEL','TEST_DAY','OTHER'])[(idx::int % 4) + 1],
              now() - make_interval(days => (idx::int % 20) + 1, hours => 3),
              now() - make_interval(days => (idx::int % 20) + 1, hours => 2)
       FROM unnest($1::bigint[], $2::bigint[]) WITH ORDINALITY AS t(v_id, p_id, idx)`,
      [vehIds, instPersonIds]
    );

    await db.query(
      `INSERT INTO incident (vehicle_id, kind, notes, reported_at, status, resolved_at, cost_paise)
       SELECT v_id,
              (ARRAY['WONT_START','BREAKDOWN','ACCIDENT','DAMAGE'])[(idx::int % 4) + 1],
              'Bulk fleet incident #' || idx,
              now() - make_interval(days => (idx::int % 45) + 1),
              'RESOLVED',
              now() - make_interval(days => (idx::int % 45)),
              (1500 + (idx::int % 5) * 500) * 100
       FROM unnest($1::bigint[]) WITH ORDINALITY AS t(v_id, idx)`,
      [vehIds]
    );

    // 4. 500 Learners + 500 People + 500 Enquiries + 500 Enrollments + Guardians + Consents + Signed Forms
    const lPhones = [];
    const lNames = [];
    const lGenders = [];
    const lDobs = [];
    const lLangs = [];
    const lLats = [];
    const lLngs = [];
    const lAddrs = [];

    for (let i = 1; i <= COUNT; i++) {
      const [area, lat, lng] = pick(AREAS, i + 3);
      lPhones.push(`8000${String(i).padStart(6, '0')}`);
      lNames.push(`${pick(FIRST_NAMES, i * 7)} ${pick(LAST_NAMES, i * 5)} ${i}`);
      lGenders.push(i % 2 === 0 ? 'F' : 'M');
      lDobs.push(`19${88 + (i % 15)}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`);
      lLangs.push(pick(['en', 'mr', 'hi'], i));
      lLats.push(lat);
      lLngs.push(lng);
      lAddrs.push(`Flat ${i}, ${area}, Pune 41100${i % 9 + 1}`);
    }

    const { rows: learnerPersons } = await db.query(
      `INSERT INTO person (full_name, phone, gender, dob, preferred_lang, pickup_lat, pickup_lng, address)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::date[], $5::text[], $6::numeric[], $7::numeric[], $8::text[])
       ON CONFLICT (phone) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id, full_name, phone`,
      [lNames, lPhones, lGenders, lDobs, lLangs, lLats, lLngs, lAddrs]
    );
    const learnerPersonIds = learnerPersons.map((p) => p.id);

    // 500 Enquiries across sources and statuses
    const enqSources = learnerPersons.map((_, i) => pick(['CALL', 'MISSED_CALL', 'WALK_IN', 'WHATSAPP', 'WEB', 'REFERRAL'], i));
    const enqVehicles = learnerPersons.map((_, i) => (i % 3 === 2 ? 'SCOOTER' : 'CAR'));
    const enqStatuses = learnerPersons.map((_, i) => pick(['NEW', 'CONTACTED', 'TRIAL_BOOKED', 'ENROLLED', 'LOST'], i));
    const enqLostReasons = enqStatuses.map((s) => (s === 'LOST' ? 'Joined later' : null));
    const enqNotes = learnerPersons.map((_, i) => `Bulk enquiry #${i + 1}`);

    await db.query(
      `INSERT INTO enquiry (person_id, source, vehicle_wanted, preferred_time, pickup_needed, wants_woman_instructor, notes, status, lost_reason, next_followup_at)
       SELECT p_id, src, veh, 'MORNING', (idx % 2 = 0), (idx % 4 = 0), note, st, lr,
              now() + make_interval(hours => CASE WHEN idx % 5 = 0 THEN -4 ELSE (idx::int % 48) + 1 END)
       FROM unnest($1::bigint[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[]) WITH ORDINALITY AS t(p_id, src, veh, note, st, lr, idx)`,
      [learnerPersonIds, enqSources, enqVehicles, enqNotes, enqStatuses, enqLostReasons]
    );

    const { rows: learners } = await db.query(
      `INSERT INTO learner (person_id, wants_woman_instructor, preferred_instructor_id, parent_can_view)
       SELECT p_id, (idx % 5 = 0), i_id, (idx % 2 = 0)
       FROM unnest($1::bigint[], $2::bigint[]) WITH ORDINALITY AS t(p_id, i_id, idx)
       ON CONFLICT (person_id) DO UPDATE SET parent_can_view = EXCLUDED.parent_can_view
       RETURNING id, person_id`,
      [learnerPersonIds, instructors.map((i) => i.id)]
    );
    const learnerIds = learners.map((l) => l.id);

    // 500 Enrollments (matching vehicle kind of instructor/vehicle for index i)
    const courseIds = [];
    const coursePrices = [];
    const courseLessons = [];
    const courseVehKinds = [];
    const courseMinutes = [];
    for (let i = 0; i < COUNT; i++) {
      const code = i % 3 === 2 ? 'TW' : i % 2 === 0 ? 'CAR_LIC' : 'CAR_L';
      const c = coursesByCode[code];
      courseIds.push(c.id);
      coursePrices.push(c.price_paise);
      courseLessons.push(c.lessons_included);
      courseVehKinds.push(c.vehicle_kind);
      courseMinutes.push(c.lesson_minutes);
    }

    const { rows: enrollments } = await db.query(
      `INSERT INTO enrollment (learner_id, course_id, price_snapshot_paise, lessons_included, status)
       SELECT l_id, c_id, price, cnt, 'ACTIVE'
       FROM unnest($1::bigint[], $2::bigint[], $3::int[], $4::int[]) AS t(l_id, c_id, price, cnt)
       ON CONFLICT (learner_id, course_id) WHERE status = 'ACTIVE' DO UPDATE SET price_snapshot_paise = EXCLUDED.price_snapshot_paise
       RETURNING id, learner_id, price_snapshot_paise`,
      [learnerIds, courseIds, coursePrices, courseLessons]
    );
    const enrollmentIds = enrollments.map((e) => e.id);

    // 500 Guardians, Consents, Signed Forms, 1000 Instalments
    await db.query(
      `INSERT INTO guardian (learner_id, person_id, relation, is_payer)
       SELECT l_id, p_id, 'FATHER', true
       FROM unnest($1::bigint[], $2::bigint[]) AS t(l_id, p_id)
       ON CONFLICT (learner_id, person_id) DO NOTHING`,
      [learnerIds, instPersonIds]
    );

    await db.query(
      `INSERT INTO consent (person_id, purpose, method)
       SELECT p_id, 'ENROLMENT', 'SIGNATURE' FROM unnest($1::bigint[]) AS p_id`,
      [learnerPersonIds]
    );

    const formHashes = enrollmentIds.map((id) => crypto.createHash('sha256').update(`bulk-form-${id}`).digest('hex'));
    await db.query(
      `INSERT INTO signed_form (enrollment_id, form_json, form_sha256, signature_png, user_agent)
       SELECT e_id, jsonb_build_object('bulk', true, 'enrollmentId', e_id), sha, $3, 'FirstGear-Bulk-Seed'
       FROM unnest($1::bigint[], $2::text[]) AS t(e_id, sha)
       ON CONFLICT (enrollment_id) DO NOTHING`,
      [enrollmentIds, formHashes, dummyPng]
    );

    await db.query(
      `INSERT INTO instalment (enrollment_id, seq, due_event, amount_paise)
       SELECT e_id, s.seq, s.evt, GREATEST(1, price / 2)
       FROM unnest($1::bigint[], $2::int[]) AS t(e_id, price)
       CROSS JOIN (VALUES (1, 'ON_JOINING'), (2, 'BEFORE_TEST')) AS s(seq, evt)
       ON CONFLICT (enrollment_id, seq) DO NOTHING`,
      [enrollmentIds, coursePrices]
    );

    // 5. 500 Lessons + 1,500 Resource Holds (1-to-1 learner/instructor/vehicle on a dedicated past date so 0 overlaps!)
    const lessonDate = addDays(today, -15);
    const lessonStart = istDateTime(lessonDate, '09:00');
    const lessonEnds = courseMinutes.map((m) => new Date(lessonStart.getTime() + m * 60_000));

    const { rows: lessons } = await db.query(
      `INSERT INTO lesson (enrollment_id, learner_id, instructor_id, vehicle_id, kind, starts_at, ends_at, status)
       SELECT e_id, l_id, i_id, v_id, 'PRACTICAL', $5::timestamptz, end_at, 'DONE'
       FROM unnest($1::bigint[], $2::bigint[], $3::bigint[], $4::bigint[], $6::timestamptz[]) AS t(e_id, l_id, i_id, v_id, end_at)
       RETURNING id`,
      [enrollmentIds, learnerIds, instructors.map((i) => i.id), vehIds, lessonStart, lessonEnds]
    );
    const lessonIds = lessons.map((l) => l.id);

    await db.query(
      `INSERT INTO resource_hold (resource_id, slot, lesson_id, reason)
       SELECT r.id, tstzrange(l.starts_at, l.ends_at), l.id, 'LESSON'
       FROM lesson l
       JOIN resource r ON (r.kind = 'INSTRUCTOR' AND r.ref_id = l.instructor_id)
                       OR (r.kind = 'VEHICLE' AND r.ref_id = l.vehicle_id)
                       OR (r.kind = 'LEARNER' AND r.ref_id = l.learner_id)
       WHERE l.id = ANY($1::bigint[])
       ON CONFLICT DO NOTHING`,
      [lessonIds]
    );

    // 6. 500 Lesson Skill Ratings + 500 Lesson Notes
    const skillIds = courseVehKinds.map((vk, idx) => (vk === 'SCOOTER' ? twSkills[idx % twSkills.length].id : carSkills[idx % carSkills.length].id));
    await db.query(
      `INSERT INTO lesson_skill (lesson_id, skill_id, rating)
       SELECT l_id, s_id, (idx % 4) + 1
       FROM unnest($1::bigint[], $2::int[]) WITH ORDINALITY AS t(l_id, s_id, idx)
       ON CONFLICT DO NOTHING`,
      [lessonIds, skillIds]
    );

    await db.query(
      `INSERT INTO lesson_note (lesson_id, note)
       SELECT l_id, 'Bulk feedback #' || idx || ': smooth clutch and mirror checks.'
       FROM unnest($1::bigint[]) WITH ORDINALITY AS t(l_id, idx)
       ON CONFLICT DO NOTHING`,
      [lessonIds]
    );

    // 7. 500 Invoices, 500 Invoice Lines, 500 Payments, 500 Payment Allocations
    const fy = financialYear();
    const { rows: counterRow } = await db.query(
      `INSERT INTO invoice_counter (fy, last_no) VALUES ($1, 1000)
       ON CONFLICT (fy) DO UPDATE SET last_no = GREATEST(invoice_counter.last_no, 1000) + $2
       RETURNING last_no`,
      [fy, COUNT]
    );
    const startNo = counterRow[0].last_no - COUNT + 1;

    const invNumbers = [];
    const invTaxable = [];
    const invCgst = [];
    const invSgst = [];
    const invTotals = [];
    const invPayAmounts = [];

    for (let i = 0; i < COUNT; i++) {
      const g = splitGst(coursePrices[i], true);
      invNumbers.push(`FG/${fy}/${String(startNo + i).padStart(6, '0')}`);
      invTaxable.push(g.taxable);
      invCgst.push(g.cgst);
      invSgst.push(g.sgst);
      invTotals.push(g.total);
      invPayAmounts.push(i % 2 === 0 ? Math.round(g.total / 2) : g.total);
    }

    const { rows: invoices } = await db.query(
      `INSERT INTO invoice (number, fy, learner_id, enrollment_id, taxable_paise, cgst_paise, sgst_paise, pure_agent_paise, total_paise)
       SELECT num, $2, l_id, e_id, tax, cg, sg, 0, tot
       FROM unnest($1::text[], $3::bigint[], $4::bigint[], $5::int[], $6::int[], $7::int[], $8::int[])
         AS t(num, l_id, e_id, tax, cg, sg, tot)
       RETURNING id, learner_id`,
      [invNumbers, fy, learnerIds, enrollmentIds, invTaxable, invCgst, invSgst, invTotals]
    );

    await db.query(
      `INSERT INTO invoice_line (invoice_id, kind, description, sac, taxable, value_paise, cgst_paise, sgst_paise, amount_paise)
       SELECT inv_id, 'COURSE', 'Driving course fee', '999293', true, tax, cg, sg, tot
       FROM unnest($1::bigint[], $2::int[], $3::int[], $4::int[], $5::int[]) AS t(inv_id, tax, cg, sg, tot)`,
      [invoices.map((i) => i.id), invTaxable, invCgst, invSgst, invTotals]
    );

    const payModes = learnerIds.map((_, i) => pick(['UPI', 'CASH', 'CARD'], i));
    const payRefs = payModes.map((m, i) => (m === 'CASH' ? null : `BLKUTR${String(i + 1).padStart(8, '0')}`));

    const { rows: payments } = await db.query(
      `INSERT INTO payment (learner_id, amount_paise, mode, reference)
       SELECT l_id, amt, m, ref
       FROM unnest($1::bigint[], $2::int[], $3::text[], $4::text[]) AS t(l_id, amt, m, ref)
       RETURNING id`,
      [learnerIds, invPayAmounts, payModes, payRefs]
    );

    await db.query(
      `INSERT INTO payment_allocation (payment_id, invoice_id, amount_paise)
       SELECT p_id, inv_id, amt
       FROM unnest($1::bigint[], $2::bigint[], $3::int[]) AS t(p_id, inv_id, amt)`,
      [payments.map((p) => p.id), invoices.map((i) => i.id), invPayAmounts]
    );

    // 8. 500 Mock Attempts
    await db.query(
      `INSERT INTO mock_attempt (learner_id, question_ids, started_at, finished_at, score, passed, timed_out)
       SELECT l_id, $2::int[], now() - INTERVAL '2 days', now() - INTERVAL '2 days' + INTERVAL '6 minutes',
              8 + (idx % 8), (8 + (idx % 8)) >= 9, false
       FROM unnest($1::bigint[]) WITH ORDINALITY AS t(l_id, idx)`,
      [learnerIds, questionIds15]
    );

    // 9. 500 Licence Cases + 500 Test Bookings (obeying guard_test_booking trigger)
    const lcClasses = courseVehKinds.map((vk) => (vk === 'SCOOTER' ? 'MCWG' : 'LMV'));
    const lcStages = learnerIds.map((_, i) => pick(['LL_ISSUED', 'DL_TEST_BOOKED', 'DL_FAILED', 'DL_PASSED'], i));
    const llIssuedOn = addDays(today, -90);
    const llValidTill = addDays(today, 90);

    const { rows: cases } = await db.query(
      `INSERT INTO licence_case (learner_id, class, stage, ll_number, ll_issued_on, ll_valid_till)
       SELECT l_id, cls, st, 'MH12LL' || lpad(idx::text, 7, '0'), $4::date, $5::date
       FROM unnest($1::bigint[], $2::text[], $3::text[]) WITH ORDINALITY AS t(l_id, cls, st, idx)
       ON CONFLICT (learner_id, class) DO UPDATE SET stage = EXCLUDED.stage
       RETURNING id, stage`,
      [learnerIds, lcClasses, lcStages, llIssuedOn, llValidTill]
    );

    const pastTestSlot = istDateTime(addDays(today, -20), '10:00');
    const futureTestSlot = istDateTime(addDays(today, 10), '10:00');
    const tbSlots = cases.map((c) => (c.stage === 'DL_TEST_BOOKED' ? futureTestSlot : pastTestSlot));
    const tbResults = cases.map((c) => (c.stage === 'DL_PASSED' ? 'PASS' : c.stage === 'DL_FAILED' ? 'FAIL' : null));

    await db.query(
      `INSERT INTO test_booking (licence_case_id, slot_at, attempt_no, vehicle_id, result)
       SELECT c_id, sl, 1, v_id, res
       FROM unnest($1::bigint[], $2::timestamptz[], $3::bigint[], $4::text[]) AS t(c_id, sl, v_id, res)
       ON CONFLICT (licence_case_id, attempt_no) DO NOTHING`,
      [cases.map((c) => c.id), tbSlots, vehIds, tbResults]
    );

    // 10. 500 Traffic Fines
    const challanNos = vehIds.map((_, i) => `MH12BLK${String(i + 1).padStart(6, '0')}`);
    const fineStatuses = vehIds.map((_, i) => (i % 5 === 0 ? 'UNMATCHED' : i % 4 === 0 ? 'PAID' : 'ASSIGNED'));
    await db.query(
      `INSERT INTO traffic_fine (challan_no, vehicle_id, offence_at, offence, amount_paise, source, matched_lesson_id, responsible_person_id, learner_person_id, status)
       SELECT ch, v_id, $6::timestamptz, 'Signal jump', 50000, 'SMS',
              CASE WHEN st = 'UNMATCHED' THEN NULL ELSE l_id END,
              CASE WHEN st = 'UNMATCHED' THEN NULL ELSE ip_id END,
              CASE WHEN st = 'UNMATCHED' THEN NULL ELSE lp_id END,
              st
       FROM unnest($1::text[], $2::bigint[], $3::bigint[], $4::bigint[], $5::bigint[], $7::text[])
         AS t(ch, v_id, l_id, ip_id, lp_id, st)
       ON CONFLICT (challan_no) DO NOTHING`,
      [challanNos, vehIds, lessonIds, instPersonIds, learnerPersonIds, lessonStart, fineStatuses]
    );

    // 11. 500 Messages in Outbox
    const msgStatuses = learnerPhonesSlice(lPhones).map((_, i) => pick(['QUEUED', 'SENT', 'FAILED'], i));
    await db.query(
      `INSERT INTO message_outbox (to_phone, lang, template, body, status, sent_at)
       SELECT ph, ln, 'lesson_reminder', 'FirstGear bulk reminder #' || idx, st,
              CASE WHEN st = 'SENT' THEN now() ELSE NULL END
       FROM unnest($1::text[], $2::text[], $3::text[]) WITH ORDINALITY AS t(ph, ln, st, idx)`,
      [lPhones, lLangs, msgStatuses]
    );

    // 12. 500 RBAC Users (bulk learner accounts) + 500 Audit Logs
    const usernames = learnerIds.map((_, i) => `bulk.learner.${i + 1}`);
    const { rows: bulkUsers } = await db.query(
      `INSERT INTO app_user (username, full_name, phone, password_hash, role, learner_id)
       SELECT u, fn, ph, $4, 'LEARNER', l_id
       FROM unnest($1::text[], $2::text[], $3::text[], $5::bigint[]) AS t(u, fn, ph, l_id)
       ON CONFLICT (username) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id, username`,
      [usernames, lNames, lPhones, pwHash, learnerIds]
    );

    await db.query(
      `INSERT INTO rbac_audit_log (user_id, actor_role, action, target, allowed, ip_address)
       SELECT u_id, 'LEARNER',
              CASE WHEN idx % 6 = 0 THEN 'ACCESS_DENIED' ELSE 'LOGIN' END,
              uname,
              (idx % 6 <> 0),
              '127.0.0.1'
       FROM unnest($1::bigint[], $2::text[]) WITH ORDINALITY AS t(u_id, uname, idx)`,
      [bulkUsers.map((u) => u.id), bulkUsers.map((u) => u.username)]
    );
  });

  // Print live table counts for verification
  const tables = [
    'person', 'instructor', 'vehicle', 'enquiry', 'learner', 'enrollment',
    'lesson', 'resource_hold', 'invoice', 'payment', 'mock_attempt',
    'licence_case', 'test_booking', 'vehicle_document', 'vehicle_service',
    'fuel_log', 'daily_check', 'incident', 'vehicle_usage', 'traffic_fine',
    'message_outbox', 'app_user', 'rbac_audit_log',
  ];
  const counts = {};
  for (const t of tables) {
    const { rows } = await pool.query(`SELECT count(*)::int AS c FROM ${t}`);
    counts[t] = rows[0].c;
  }
  console.log(`Bulk seeded ${COUNT} entities per type. Current table counts:`);
  console.table(counts);
}

function learnerPhonesSlice(arr) {
  return arr;
}

try {
  await main();
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await pool.end();
}

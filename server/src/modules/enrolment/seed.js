// Demo data: enquiries from every channel (some overdue), invoices for every
// enrolment, half/full/no payments, a guardian with parent-view consent.
import { withTransaction } from '../../db.js';
import { addDays, istDateTime, todayIST } from '../../time.js';
import { bookLesson, insertLessonWithHolds } from '../scheduling/service.js';
import { billUsedLessons, createCourseInvoice, recordPayment } from './billing.js';

export const order = 20;

const SOURCES = ['CALL', 'WALK_IN', 'WHATSAPP', 'REFERRAL', 'WEB', 'CALL', 'MISSED_CALL', 'WALK_IN'];
const FULLY_PAID = ['Meera Iyer', 'Divya Rao', 'Nikhil Jadhav', 'Siddharth Mehta', 'Pooja Nair'];
const NOTHING_PAID = ['Kabir Shaikh', 'Tanvi Kale'];
const MODES = [['UPI', 'UTR'], ['CASH', null], ['CARD', 'SLIP']];

async function addEnquiry(db, { name, phone, source, vehicle, status, hoursAgo, followUpHours, notes, woman = false, lostReason = null }) {
  const { rows } = await db.query(
    `INSERT INTO person (full_name, phone) VALUES ($1, $2)
     ON CONFLICT (phone) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`,
    [name, phone]
  );
  const { rows: e } = await db.query(
    `INSERT INTO enquiry (person_id, source, vehicle_wanted, status, notes, wants_woman_instructor, lost_reason,
                          created_at, next_followup_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now() - make_interval(hours => $8::int), now() + make_interval(hours => $9::int))
     RETURNING id`,
    [rows[0].id, source, vehicle, status, notes ?? null, woman, lostReason, hoursAgo, followUpHours]
  );
  return { personId: rows[0].id, enquiryId: e[0].id };
}

export async function seed(db) {
  // Every enrolled learner came from an enquiry, and gets a course invoice.
  const { rows: enrolled } = await db.query(
    `SELECT ln.id AS learner_id, ln.person_id, p.full_name, e.id AS enrollment_id, e.created_at, c.vehicle_kind
     FROM enrollment e JOIN learner ln ON ln.id = e.learner_id JOIN person p ON p.id = ln.person_id
     JOIN course c ON c.id = e.course_id
     ORDER BY e.created_at, e.id`
  );
  for (const [k, r] of enrolled.entries()) {
    await db.query(
      `INSERT INTO enquiry (person_id, source, vehicle_wanted, status, created_at, next_followup_at)
       VALUES ($1, $2, $3, 'ENROLLED', $4::timestamptz - INTERVAL '2 days', $4)`,
      [r.person_id, SOURCES[k % SOURCES.length], r.vehicle_kind, r.created_at]
    );
    await withTransaction((tx) => createCourseInvoice(tx, r.enrollment_id, r.created_at));
  }

  await billUsedLessons(); // refresher lessons already taken

  // Payments: some paid in full, most paid half on joining, two not yet.
  const { rows: dues } = await db.query(
    `SELECT b.learner_id, p.full_name, sum(b.due_paise)::int AS due, min(i.issued_at) AS issued_at
     FROM invoice_balance b JOIN invoice i ON i.id = b.invoice_id
     JOIN learner ln ON ln.id = b.learner_id JOIN person p ON p.id = ln.person_id
     GROUP BY b.learner_id, p.full_name ORDER BY b.learner_id`
  );
  for (const [k, d] of dues.entries()) {
    if (NOTHING_PAID.includes(d.full_name) || d.due <= 0) continue;
    const amount = FULLY_PAID.includes(d.full_name) ? d.due : Math.round(d.due / 2);
    const [mode, refPrefix] = MODES[k % MODES.length];
    await recordPayment(
      { learnerId: d.learner_id, amountPaise: amount, mode, reference: refPrefix ? `${refPrefix}${400000 + k}` : null },
      { receivedAt: new Date(d.issued_at.getTime() + 3_600_000), silent: true }
    );
  }

  // Aarav's father is the payer and may see progress (Aarav consented).
  const { rows: aarav } = await db.query(
    `SELECT ln.id, ln.person_id FROM learner ln JOIN person p ON p.id = ln.person_id WHERE p.full_name = 'Aarav Kulkarni'`
  );
  if (aarav.length) {
    const { rows: father } = await db.query(`INSERT INTO person (full_name, phone) VALUES ('Sanjay Kulkarni', '9890011299') RETURNING id`);
    await db.query(`INSERT INTO guardian (learner_id, person_id, relation) VALUES ($1, $2, 'FATHER')`, [aarav[0].id, father[0].id]);
    await db.query('UPDATE learner SET parent_can_view = true WHERE id = $1', [aarav[0].id]);
    await db.query(
      `INSERT INTO consent (person_id, purpose, method) VALUES ($1, 'ENROLMENT', 'SIGNATURE'), ($1, 'PARENT_VIEW', 'SIGNATURE')`,
      [aarav[0].person_id]
    );
  }

  // Open enquiries for the front desk.
  await addEnquiry(db, { name: 'Neha Verma', phone: '9890011201', source: 'CALL', vehicle: 'CAR', status: 'NEW', hoursAgo: 3, followUpHours: -1, notes: 'Office worker, nervous. Wants a trial lesson first.' });
  await addEnquiry(db, { name: 'Caller 9890011202', phone: '9890011202', source: 'MISSED_CALL', vehicle: null, status: 'NEW', hoursAgo: 14, followUpHours: -13 });
  await addEnquiry(db, { name: 'Om Kumar', phone: '9890011203', source: 'WALK_IN', vehicle: 'CAR', status: 'NEW', hoursAgo: 1, followUpHours: 1, notes: 'Father walked in to enrol him. Om just turned 18.' });
  await addEnquiry(db, { name: 'Kunal Shah', phone: '9890011204', source: 'CALL', vehicle: 'SCOOTER', status: 'CONTACTED', hoursAgo: 26, followUpHours: 20, notes: 'College student, evenings only.' });
  await addEnquiry(db, { name: 'Manish Tiwari', phone: '9890011205', source: 'WEB', vehicle: 'SCOOTER', status: 'LOST', hoursAgo: 120, followUpHours: -100, lostReason: 'Fees too high' });
  await addEnquiry(db, { name: 'Gauri Naik', phone: '9890011206', source: 'WHATSAPP', vehicle: 'CAR', status: 'LOST', hoursAgo: 200, followUpHours: -180, lostReason: 'Too far for pick-up' });

  // Shreya asked for a woman instructor; trial booked tomorrow evening.
  const shreya = await addEnquiry(db, { name: 'Shreya Kapoor', phone: '9890011207', source: 'WHATSAPP', vehicle: 'CAR', status: 'CONTACTED', hoursAgo: 20, followUpHours: 2, woman: true });
  const { rows: sl } = await db.query('INSERT INTO learner (person_id, wants_woman_instructor) VALUES ($1, true) RETURNING id', [shreya.personId]);
  await bookLesson({ learnerId: sl[0].id, startsAt: istDateTime(addDays(todayIST(), 1), '17:00').toISOString(), kind: 'TRIAL', vehicleKind: 'CAR' })
    .then(() => db.query(`UPDATE enquiry SET status = 'TRIAL_BOOKED' WHERE id = $1`, [shreya.enquiryId]))
    .catch((err) => console.log(`  trial skipped: ${err.message}`));

  // Aditi had her trial yesterday and it went well: ready to enrol.
  const aditi = await addEnquiry(db, { name: 'Aditi Rane', phone: '9890011208', source: 'REFERRAL', vehicle: 'CAR', status: 'TRIAL_BOOKED', hoursAgo: 50, followUpHours: -2, notes: 'Referred by Meera Iyer.' });
  const { rows: al } = await db.query('INSERT INTO learner (person_id) VALUES ($1) RETURNING id', [aditi.personId]);
  const start = istDateTime(addDays(todayIST(), -1), '10:15');
  await withTransaction((tx) =>
    insertLessonWithHolds(tx, {
      learnerId: al[0].id, instructorId: 1, vehicleId: 1, kind: 'TRIAL', status: 'DONE',
      startsAt: start, endsAt: new Date(start.getTime() + 45 * 60_000),
    })
  ).catch((err) => console.log(`  past trial skipped: ${err.message}`));
}

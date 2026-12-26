// Demo data: skill ratings that improve over time (Aarav still struggles with
// the hill start and reverse parking), notes, practice tests and licence cases
// covering every stage, including one LL about to expire.
import { addDays, istDateTime, todayIST } from '../../time.js';
import { bookTest } from './licence.js';

export const order = 30;

const NOTES = [
  'Good steering. Keep checking mirrors before moving off.',
  'Clutch control better today. Practise the biting point at home in your head.',
  'Nervous in traffic at first, calmer by the end. Good progress.',
  'Lane discipline improving. Signal earlier before turns.',
];

async function learnerId(db, name) {
  const { rows } = await db.query('SELECT ln.id FROM learner ln JOIN person p ON p.id = ln.person_id WHERE p.full_name = $1', [name]);
  return rows[0]?.id;
}

async function rateHistory(db) {
  const { rows: lessons } = await db.query(
    `SELECT l.id, l.learner_id, p.full_name, v.kind,
            row_number() OVER (PARTITION BY l.learner_id ORDER BY l.starts_at) - 1 AS n,
            count(*) OVER (PARTITION BY l.learner_id) AS total
     FROM lesson l JOIN vehicle v ON v.id = l.vehicle_id JOIN learner ln ON ln.id = l.learner_id JOIN person p ON p.id = ln.person_id
     WHERE l.status = 'DONE' AND l.kind IN ('PRACTICAL', 'EXTRA')
     ORDER BY l.learner_id, l.starts_at`
  );
  const { rows: skills } = await db.query('SELECT id, code, vehicle_kind, sort_order FROM skill ORDER BY vehicle_kind, sort_order');
  for (const l of lessons) {
    const list = skills.filter((s) => s.vehicle_kind === l.kind);
    const lessonsPerSkill = l.kind === 'CAR' ? 1 : 1.5;
    for (const [i, s] of list.entries()) {
      const introducedAt = Math.floor(i * lessonsPerSkill);
      if (l.n < introducedAt || l.n > introducedAt + 6) continue; // practised in a window after it is introduced
      let rating = Math.min(4, 1 + Math.floor((l.n - introducedAt) / 2));
      if (l.full_name === 'Aarav Kulkarni' && ['CAR_HILL', 'CAR_REV_PARK'].includes(s.code)) rating = Math.min(rating, 2);
      await db.query('INSERT INTO lesson_skill (lesson_id, skill_id, rating) VALUES ($1, $2, $3)', [l.id, s.id, rating]);
    }
    if (l.n >= l.total - 2) {
      const note = l.full_name === 'Aarav Kulkarni'
        ? 'Steering is fine. Hill start: rolled back twice. Reverse parking needs more practice.'
        : NOTES[(l.id + l.n) % NOTES.length];
      await db.query('INSERT INTO lesson_note (lesson_id, note, written_at) VALUES ($1, $2, now())', [l.id, note]);
    }
  }
}

async function mockAttempt(db, learner, score, daysAgo) {
  const { rows: qs } = await db.query('SELECT id, answer_idx, jsonb_array_length(options) AS n FROM question ORDER BY random() LIMIT 15');
  const finished = new Date(Date.now() - daysAgo * 86_400_000);
  const { rows } = await db.query(
    `INSERT INTO mock_attempt (learner_id, question_ids, started_at, finished_at, score, passed)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [learner, qs.map((q) => q.id), new Date(finished.getTime() - 6 * 60_000), finished, score, score >= 9]
  );
  for (const [i, q] of qs.entries()) {
    const correct = i < score;
    await db.query(
      'INSERT INTO attempt_answer (attempt_id, question_id, chosen_idx, correct) VALUES ($1, $2, $3, $4)',
      [rows[0].id, q.id, correct ? q.answer_idx : (q.answer_idx + 1) % q.n, correct]
    );
  }
}

async function licenceCase(db, name, cls, { stage, issuedDaysAgo = null, validDaysLeft = null, llTestInDays = null }) {
  const id = await learnerId(db, name);
  if (!id) return null;
  const today = todayIST();
  const issued = issuedDaysAgo == null ? null : addDays(today, -issuedDaysAgo);
  const validTill = issued == null ? null : validDaysLeft != null ? addDays(today, validDaysLeft) : addDays(issued, 182);
  const { rows } = await db.query(
    `INSERT INTO licence_case (learner_id, class, stage, ll_number, ll_issued_on, ll_valid_till, ll_test_on)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [id, cls, stage, issued ? `MH12/${20260000 + id}` : null, issued, validTill, llTestInDays == null ? null : addDays(today, llTestInDays)]
  );
  return rows[0].id;
}

async function pastTest(db, caseId, daysAgo, attemptNo, result, failedItems = null) {
  await db.query(
    `INSERT INTO test_booking (licence_case_id, slot_at, attempt_no, result, failed_items)
     VALUES ($1, $2, $3, $4, $5)`,
    [caseId, istDateTime(addDays(todayIST(), -daysAgo), '10:00'), attemptNo, result, failedItems]
  );
}

// Scene 3: steering is fine, but reverse parking and the hill start still go wrong.
async function aaravLatest(db) {
  const { rows } = await db.query(
    `SELECT l.id FROM lesson l JOIN learner ln ON ln.id = l.learner_id JOIN person p ON p.id = ln.person_id
     WHERE p.full_name = 'Aarav Kulkarni' AND l.status = 'DONE' ORDER BY l.starts_at DESC LIMIT 1`
  );
  if (!rows.length) return;
  await db.query(
    `INSERT INTO lesson_skill (lesson_id, skill_id, rating)
     SELECT $1, id, CASE WHEN code IN ('CAR_HILL', 'CAR_REV_PARK') THEN 2 WHEN sort_order <= 3 THEN 4 ELSE 3 END
     FROM skill WHERE vehicle_kind = 'CAR' AND (sort_order <= 11 OR code IN ('CAR_HILL', 'CAR_REV_PARK'))
     ON CONFLICT (lesson_id, skill_id) DO UPDATE SET rating = EXCLUDED.rating`,
    [rows[0].id]
  );
}

export async function seed(db) {
  await rateHistory(db);
  await aaravLatest(db);

  for (const [name, scores] of [['Aarav Kulkarni', [10, 12, 13]], ['Rohit Sharma', [13, 14]], ['Yash Pawar', [12, 13, 14]], ['Ishita Gupta', [8, 11]], ['Kabir Shaikh', [7]]]) {
    const id = await learnerId(db, name);
    for (const [k, s] of scores.entries()) await mockAttempt(db, id, s, scores.length - k + 1);
  }

  // Aarav: LL 25 days old, so a driving test is refused for 5 more days.
  await licenceCase(db, 'Aarav Kulkarni', 'LMV', { stage: 'LL_ISSUED', issuedDaysAgo: 25 });
  // Rohit: LL expires in 12 days and no test is booked -> red alert.
  await licenceCase(db, 'Rohit Sharma', 'LMV', { stage: 'LL_ISSUED', issuedDaysAgo: 170, validDaysLeft: 12 });
  // Nikhil failed on the gradient 10 days ago, can retest now.
  const nikhil = await licenceCase(db, 'Nikhil Jadhav', 'LMV', { stage: 'DL_FAILED', issuedDaysAgo: 90 });
  await pastTest(db, nikhil, 10, 1, 'FAIL', ['Gradient: rolled back']);
  // Passed on the first try.
  const divya = await licenceCase(db, 'Divya Rao', 'LMV', { stage: 'DL_PASSED', issuedDaysAgo: 70 });
  await pastTest(db, divya, 3, 1, 'PASS');
  const meera = await licenceCase(db, 'Meera Iyer', 'LMV', { stage: 'DL_PASSED', issuedDaysAgo: 60 });
  await pastTest(db, meera, 8, 1, 'PASS');
  const sid = await licenceCase(db, 'Siddharth Mehta', 'MCWG', { stage: 'DL_PASSED', issuedDaysAgo: 50 });
  await pastTest(db, sid, 15, 1, 'PASS');
  // Pooja's test is in 5 days: booking reserves Car 4, the car she practised in.
  const pooja = await licenceCase(db, 'Pooja Nair', 'LMV', { stage: 'LL_ISSUED', issuedDaysAgo: 60 });
  await bookTest(pooja, { slotAt: istDateTime(addDays(todayIST(), 5), '10:00').toISOString() }).catch((err) =>
    console.log(`  Pooja's test skipped: ${err.message}`)
  );
  await licenceCase(db, 'Arjun Patil', 'MCWG', { stage: 'LL_ISSUED', issuedDaysAgo: 40 });
  // Learner's licence test next week (scene 3: "ten learners take their LL test next week").
  for (const name of ['Yash Pawar', 'Ishita Gupta', 'Ananya Joshi', 'Ritu Singh', 'Tanvi Kale', 'Kabir Shaikh']) {
    await licenceCase(db, name, 'LMV', { stage: 'LL_APPLIED', llTestInDays: 5 });
  }
  await licenceCase(db, 'Sanika Deshpande', 'MCWG', { stage: 'LL_APPLIED', llTestInDays: 6 });
}

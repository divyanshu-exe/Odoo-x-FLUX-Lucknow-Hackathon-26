import { pool, query, withTransaction } from '../../db.js';
import { HttpError, badRequest, notFound } from '../../errors.js';
import { istDateTime } from '../../time.js';
import { signToken, verifyToken } from '../../tokens.js';
import { loadLearner } from '../scheduling/service.js';
import { llReadiness } from './practice.js';

const PARENT_LINK_DAYS = 7;

export async function instructorDay(instructorId, date) {
  const { rows } = await query(
    `SELECT l.id, l.kind, l.status, l.starts_at, l.ends_at, l.pickup, l.learner_id, p.full_name AS learner_name,
            v.code AS vehicle_code, v.kind AS vehicle_kind,
            EXISTS (SELECT 1 FROM lesson_skill ls WHERE ls.lesson_id = l.id) AS rated
     FROM lesson l
     JOIN learner ln ON ln.id = l.learner_id
     JOIN person p ON p.id = ln.person_id
     JOIN vehicle v ON v.id = l.vehicle_id
     WHERE l.instructor_id = $1 AND l.starts_at >= $2 AND l.starts_at < $3 AND l.status IN ('BOOKED', 'DONE')
     ORDER BY l.starts_at`,
    [instructorId, istDateTime(date, '00:00'), istDateTime(date, '23:59')]
  );
  return rows;
}

// Everything the instructor needs on the phone before rating a lesson,
// including what the previous instructor wrote (scene: instructor on leave).
export async function ratingSheet(lessonId) {
  const { rows } = await query(
    `SELECT l.id, l.learner_id, l.starts_at, l.status, l.kind, v.kind AS vehicle_kind, v.code AS vehicle_code, p.full_name AS learner_name
     FROM lesson l JOIN vehicle v ON v.id = l.vehicle_id JOIN learner ln ON ln.id = l.learner_id JOIN person p ON p.id = ln.person_id
     WHERE l.id = $1`,
    [lessonId]
  );
  if (!rows.length) throw notFound('Lesson');
  const lesson = rows[0];
  const [progress, current] = await Promise.all([
    learnerProgress(lesson.learner_id),
    query('SELECT skill_id, rating FROM lesson_skill WHERE lesson_id = $1', [lessonId]),
  ]);
  return { lesson, progress, currentRatings: current.rows };
}

// Called by the instructor at the end of a lesson: marks it DONE (so the course
// count goes down) and stores 1-4 ratings plus a note, all in one transaction.
export async function rateLesson(lessonId, { ratings, note }) {
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `SELECT l.*, v.kind AS vehicle_kind FROM lesson l JOIN vehicle v ON v.id = l.vehicle_id WHERE l.id = $1 FOR UPDATE OF l`,
      [lessonId]
    );
    const lesson = rows[0];
    if (!lesson) throw notFound('Lesson');
    if (!['BOOKED', 'DONE'].includes(lesson.status)) throw badRequest(`This lesson was ${lesson.status.toLowerCase().replace('_', ' ')}.`);
    if (lesson.starts_at > new Date()) throw badRequest('You can rate a lesson once it has started.');

    const skillIds = ratings.map((r) => r.skillId);
    const { rows: valid } = await db.query('SELECT id FROM skill WHERE id = ANY ($1::int[]) AND vehicle_kind = $2', [skillIds, lesson.vehicle_kind]);
    if (valid.length !== new Set(skillIds).size) throw badRequest('Some skills do not belong to this vehicle type.');

    await db.query(`UPDATE lesson SET status = 'DONE' WHERE id = $1 AND status = 'BOOKED'`, [lessonId]);
    // One upsert for all skills. A skill sent twice keeps its last rating, as
    // before (a single INSERT ... ON CONFLICT cannot touch the same row twice).
    const latest = new Map(ratings.map((r) => [r.skillId, r.rating]));
    await db.query(
      `INSERT INTO lesson_skill (lesson_id, skill_id, rating)
       SELECT $1, r.skill_id, r.rating FROM unnest($2::int[], $3::smallint[]) AS r (skill_id, rating)
       ON CONFLICT (lesson_id, skill_id) DO UPDATE SET rating = EXCLUDED.rating`,
      [lessonId, [...latest.keys()], [...latest.values()]]
    );
    if (note) {
      await db.query(
        `INSERT INTO lesson_note (lesson_id, note) VALUES ($1, $2)
         ON CONFLICT (lesson_id) DO UPDATE SET note = EXCLUDED.note, written_at = now()`,
        [lessonId, note]
      );
    }
    return { lessonId, learnerId: lesson.learner_id, rated: ratings.length };
  });
}

// Skill passport: latest rating per skill, what to practise next, notes,
// readiness for both tests, and the licence timeline.
export async function learnerProgress(learnerId) {
  const ctx = await loadLearner(pool, learnerId);
  const kind = ctx.vehicle_kind ?? 'CAR';
  // Everything below only needs the learner to exist, so it runs in parallel.
  const [{ rows: skills }, notes, licence, nextLesson, ll] = await Promise.all([
    // One pass over this learner's ratings, grouped by skill: the latest
    // rating, when it was given and how often the skill was practised.
    query(
      `WITH rated AS (
         SELECT ls.skill_id,
                (array_agg(ls.rating ORDER BY l.starts_at DESC))[1] AS rating,
                max(l.starts_at) AS rated_on,
                count(*)::int AS times_practised
         FROM lesson l JOIN lesson_skill ls ON ls.lesson_id = l.id
         WHERE l.learner_id = $1
         GROUP BY ls.skill_id
       )
       SELECT s.id, s.code, s.name, s.on_rto_test, s.sort_order, r.rating, r.rated_on,
              COALESCE(r.times_practised, 0) AS times_practised
       FROM skill s
       LEFT JOIN rated r ON r.skill_id = s.id
       WHERE s.vehicle_kind = $2
       ORDER BY s.sort_order`,
      [learnerId, kind]
    ),
    query(
      `SELECT n.note, n.written_at, l.starts_at, ip.full_name AS instructor_name
       FROM lesson_note n JOIN lesson l ON l.id = n.lesson_id
       JOIN instructor i ON i.id = l.instructor_id JOIN person ip ON ip.id = i.person_id
       WHERE l.learner_id = $1 ORDER BY l.starts_at DESC LIMIT 5`,
      [learnerId]
    ),
    query(
      `SELECT c.stage, c.class, c.ll_test_on, c.ll_issued_on, c.ll_valid_till, c.dl_eligible_on,
              (SELECT min(slot_at) FROM test_booking t WHERE t.licence_case_id = c.id AND t.result IS NULL AND t.slot_at > now()) AS next_test_at
       FROM licence_case c WHERE c.learner_id = $1 ORDER BY c.id LIMIT 1`,
      [learnerId]
    ),
    query(
      `SELECT l.starts_at, ip.full_name AS instructor_name, v.code AS vehicle_code
       FROM lesson l JOIN instructor i ON i.id = l.instructor_id JOIN person ip ON ip.id = i.person_id JOIN vehicle v ON v.id = l.vehicle_id
       WHERE l.learner_id = $1 AND l.status = 'BOOKED' AND l.starts_at > now() ORDER BY l.starts_at LIMIT 1`,
      [learnerId]
    ),
    llReadiness(learnerId),
  ]);

  // Next focus: weakest skills already started (RTO test items first on ties),
  // then the next new skills in syllabus order.
  const started = skills
    .filter((s) => s.rating != null && s.rating < 4)
    .sort((a, b) => a.rating - b.rating || Number(b.on_rto_test) - Number(a.on_rto_test) || a.sort_order - b.sort_order);
  const notStarted = skills.filter((s) => s.rating == null);
  const nextFocus = [...started, ...notStarted].slice(0, 3).map((s) => ({ id: s.id, name: s.name, rating: s.rating }));

  const rtoSkills = skills.filter((s) => s.on_rto_test);
  return {
    learner: { id: ctx.id, name: ctx.full_name, course: ctx.course_name, vehicleKind: kind },
    balance: { included: ctx.lessons_included, used: ctx.used, booked: ctx.booked, leftToBook: ctx.left_to_book },
    skills,
    nextFocus,
    notes: notes.rows,
    licence: licence.rows[0] ?? null,
    nextLesson: nextLesson.rows[0] ?? null,
    readiness: {
      dl: { ready: rtoSkills.every((s) => (s.rating ?? 0) >= 3), weak: rtoSkills.filter((s) => (s.rating ?? 0) < 3).map((s) => s.name) },
      ll,
    },
  };
}

// The learner is an adult, so a parent may only see progress if the learner agreed
// (parent_can_view is set from the PARENT_VIEW consent at enrolment).
export async function createParentLink(learnerId) {
  const { rows } = await query('SELECT parent_can_view FROM learner WHERE id = $1', [learnerId]);
  if (!rows.length) throw notFound('Learner');
  if (!rows[0].parent_can_view) throw badRequest('The learner has not agreed to share progress with a parent.');
  const token = signToken({ l: learnerId, s: 'parent' }, PARENT_LINK_DAYS * 24 * 3600);
  return { path: `/p/${token}`, expiresInDays: PARENT_LINK_DAYS };
}

export async function publicProgress(token) {
  const payload = verifyToken(token);
  if (!payload || payload.s !== 'parent') throw new HttpError(401, 'This link is invalid or has expired.');
  const { rows } = await query('SELECT parent_can_view FROM learner WHERE id = $1', [payload.l]);
  if (!rows[0]?.parent_can_view) throw new HttpError(403, 'The learner has stopped sharing progress.');
  const p = await learnerProgress(payload.l);
  // Only what a parent needs: no phone numbers, no other learners.
  return {
    firstName: p.learner.name.split(' ')[0],
    course: p.learner.course,
    balance: p.balance,
    skills: p.skills.map((s) => ({ name: s.name, rating: s.rating, onRtoTest: s.on_rto_test })),
    nextFocus: p.nextFocus.map((s) => s.name),
    nextLesson: p.nextLesson,
    licence: p.licence,
    expiresAt: new Date(payload.exp * 1000),
  };
}

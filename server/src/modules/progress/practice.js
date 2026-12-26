import { query, withTransaction } from '../../db.js';
import { badRequest, conflict, notFound } from '../../errors.js';

// Same format as the Maharashtra learner's licence test.
export const QUESTIONS = 15;
export const SECONDS_PER_QUESTION = 30;
export const PASS_MARK = 9;
const GRACE_SECONDS = 20; // network delay

export async function startMock(learnerId) {
  const learner = await query('SELECT id FROM learner WHERE id = $1', [learnerId]);
  if (!learner.rows.length) throw notFound('Learner');
  const { rows: questions } = await query(
    `SELECT id, category, text, options FROM question WHERE lang = 'en' ORDER BY random() LIMIT $1`,
    [QUESTIONS]
  );
  if (questions.length < QUESTIONS) throw badRequest('The question bank needs at least 15 questions.');
  const { rows } = await query(
    'INSERT INTO mock_attempt (learner_id, question_ids) VALUES ($1, $2) RETURNING id, started_at',
    [learnerId, questions.map((q) => q.id)]
  );
  // Answers are never sent to the phone before submission.
  return {
    attemptId: rows[0].id,
    startedAt: rows[0].started_at,
    secondsPerQuestion: SECONDS_PER_QUESTION,
    passMark: PASS_MARK,
    questions,
  };
}

// answers: [{ questionId, chosenIdx | null }]. Scored on the server, with a
// server-side deadline, so the phone cannot fake a pass.
export async function submitMock(attemptId, answers) {
  return withTransaction(async (db) => {
    const { rows } = await db.query('SELECT * FROM mock_attempt WHERE id = $1 FOR UPDATE', [attemptId]);
    const attempt = rows[0];
    if (!attempt) throw notFound('Practice test');
    if (attempt.finished_at) throw conflict('This practice test was already submitted.');

    const limitMs = (QUESTIONS * SECONDS_PER_QUESTION + GRACE_SECONDS) * 1000;
    const timedOut = Date.now() - attempt.started_at.getTime() > limitMs;

    const { rows: questions } = await db.query(
      'SELECT id, category, text, options, answer_idx FROM question WHERE id = ANY ($1::int[])',
      [attempt.question_ids]
    );
    const chosen = new Map(answers.map((a) => [a.questionId, a.chosenIdx]));
    const review = questions.map((q) => {
      const pick = chosen.get(q.id) ?? null;
      return { questionId: q.id, category: q.category, text: q.text, options: q.options, chosenIdx: pick, answerIdx: q.answer_idx, correct: pick === q.answer_idx };
    });
    const score = review.filter((r) => r.correct).length;
    // All 15 answers in one INSERT instead of 15 round trips.
    await db.query(
      `INSERT INTO attempt_answer (attempt_id, question_id, chosen_idx, correct)
       SELECT $1, a.question_id, a.chosen_idx, a.correct
       FROM unnest($2::int[], $3::smallint[], $4::boolean[]) AS a (question_id, chosen_idx, correct)`,
      [attemptId, review.map((r) => r.questionId), review.map((r) => r.chosenIdx), review.map((r) => r.correct)]
    );
    const passed = !timedOut && score >= PASS_MARK;
    await db.query(
      'UPDATE mock_attempt SET finished_at = now(), score = $2, passed = $3, timed_out = $4 WHERE id = $1',
      [attemptId, score, passed, timedOut]
    );
    return { attemptId, score, passed, timedOut, passMark: PASS_MARK, review };
  });
}

// Ready for the real LL test: last 3 practice tests at 12/15 or better and no
// topic under 60%. That is a safety margin over the real pass mark of 9.
export async function llReadiness(learnerId) {
  const { rows: attempts } = await query(
    `SELECT id, score, finished_at FROM mock_attempt
     WHERE learner_id = $1 AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 3`,
    [learnerId]
  );
  const { rows: topics } = await query(
    `SELECT q.category, round(100.0 * avg(a.correct::int))::int AS percent
     FROM attempt_answer a JOIN question q ON q.id = a.question_id
     WHERE a.attempt_id = ANY ($1::bigint[])
     GROUP BY q.category ORDER BY q.category`,
    [attempts.map((a) => a.id)]
  );
  const ready = attempts.length === 3 && attempts.every((a) => a.score >= 12) && topics.every((t) => t.percent >= 60);
  return { ready, lastScores: attempts.map((a) => a.score), topics };
}

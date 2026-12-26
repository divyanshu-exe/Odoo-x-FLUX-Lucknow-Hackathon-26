import { Router } from 'express';
import { registerConstraintMessages } from '../../errors.js';
import { todayIST } from '../../time.js';
import { id, isoDate, isoDateTime, z } from '../../validate.js';
import * as licence from './licence.js';
import * as practice from './practice.js';
import * as progress from './progress.js';

registerConstraintMessages({
  ll_issued_needs_dates: "Enter the learner's licence issue date.",
  ll_dates_order: '"Valid till" must be after the issue date.',
  licence_case_learner_id_class_key: 'This learner already has a licence case for that class.',
});

const router = Router();

// ---------------------------------------------------------------- lesson ratings

router.get('/progress/instructor-day', async (req, res) => {
  const { instructorId, date } = z.object({ instructorId: id, date: isoDate.default(todayIST()) }).parse(req.query);
  res.json(await progress.instructorDay(instructorId, date));
});

router.get('/lessons/:id/rating-sheet', async (req, res) => {
  res.json(await progress.ratingSheet(id.parse(req.params.id)));
});

router.post('/lessons/:id/ratings', async (req, res) => {
  const input = z
    .object({
      ratings: z.array(z.object({ skillId: id, rating: z.number().int().min(1).max(4) })).min(1, 'Rate at least one skill').max(25),
      note: z.string().trim().max(1000).optional(),
    })
    .parse(req.body);
  res.json(await progress.rateLesson(id.parse(req.params.id), input));
});

router.get('/learners/:id/progress', async (req, res) => {
  res.json(await progress.learnerProgress(id.parse(req.params.id)));
});

router.post('/learners/:id/parent-link', async (req, res) => {
  res.json(await progress.createParentLink(id.parse(req.params.id)));
});

// Public, read-only: opened by the parent from an SMS link (no login).
router.get('/public/progress/:token', async (req, res) => {
  const token = z.string().min(20).max(500).parse(req.params.token);
  res.json(await progress.publicProgress(token));
});

// ---------------------------------------------------------------- practice tests

router.post('/mock-tests', async (req, res) => {
  const { learnerId } = z.object({ learnerId: id }).parse(req.body);
  res.status(201).json(await practice.startMock(learnerId));
});

router.post('/mock-tests/:id/submit', async (req, res) => {
  const { answers } = z
    .object({
      answers: z
        .array(z.object({ questionId: id, chosenIdx: z.number().int().min(0).max(3).nullable() }))
        .max(practice.QUESTIONS),
    })
    .parse(req.body);
  res.json(await practice.submitMock(id.parse(req.params.id), answers));
});

// ---------------------------------------------------------------- licence timeline

router.get('/licence/board', async (req, res) => res.json(await licence.board()));

router.post('/licence/cases', async (req, res) => {
  const input = z.object({ learnerId: id, class: z.enum(['MCWG', 'LMV']) }).parse(req.body);
  res.status(201).json(await licence.createCase(input.learnerId, input.class));
});

router.patch('/licence/cases/:id', async (req, res) => {
  const input = z
    .object({
      stage: z.enum(['DOCS_PENDING', 'LL_APPLIED', 'LL_ISSUED']).optional(),
      llTestOn: isoDate.optional(),
      llNumber: z.string().trim().min(5).max(30).optional(),
      llIssuedOn: isoDate.optional(),
      llValidTill: isoDate.optional(),
    })
    .refine((c) => c.stage !== 'LL_ISSUED' || c.llIssuedOn, { path: ['llIssuedOn'], message: 'Enter the issue date' })
    .parse(req.body);
  res.json(await licence.updateCase(id.parse(req.params.id), input));
});

router.post('/licence/cases/:id/tests', async (req, res) => {
  const { slotAt } = z
    .object({
      slotAt: isoDateTime.refine((s) => new Date(s).getUTCMinutes() % 15 === 0, 'Test times are on the quarter hour, e.g. 9:30'),
    })
    .parse(req.body);
  res.status(201).json(await licence.bookTest(id.parse(req.params.id), { slotAt }));
});

router.post('/licence/tests/:id/result', async (req, res) => {
  const input = z
    .object({
      result: z.enum(['PASS', 'FAIL', 'ABSENT']),
      failedItems: z.array(z.string().trim().min(2).max(80)).max(10).optional(),
    })
    .parse(req.body);
  res.json(await licence.recordResult(id.parse(req.params.id), input));
});

router.post('/licence/alerts/run', async (req, res) => res.json({ queued: await licence.sendExpiryAlerts() }));

export const jobs = [{ name: 'licence-expiry-alerts', everyMinutes: 360, run: licence.sendExpiryAlerts }];

export default router;

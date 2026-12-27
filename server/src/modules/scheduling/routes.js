import { Router } from 'express';
import { query } from '../../db.js';
import { forbidden, notFound, registerConstraintMessages } from '../../errors.js';
import { paginationFields } from '../../pagination.js';
import { todayIST } from '../../time.js';
import { id, isoDate, isoDateTime, queryBool, z } from '../../validate.js';
import { requirePermission, requireSelfLearnerOrPermission } from '../rbac/middleware.js';
import { refreshDaylight } from './daylight.js';
import * as svc from './service.js';

registerConstraintMessages({
  no_double_booking: 'That time is already taken: the instructor, vehicle or learner is busy. Pick another slot.',
  within_school_hours: 'Lessons must start and end between 6:00 AM and 8:00 PM on the same day.',
  person_phone_unique: 'Someone with this phone number is already registered.',
  car_needs_dual_control: 'School cars must have dual controls.',
  one_active_enrollment_per_course: 'This learner already has an active enrolment for that course.',
});

const router = Router();

router.get('/scheduling/learners', requirePermission('scheduling:read'), async (req, res) => {
  const input = z
    .object({
      q: z.string().trim().max(60).optional(),
      vehicleKind: z.enum(['CAR', 'SCOOTER']).optional(),
      hasCourse: queryBool.optional(),
      ...paginationFields,
    })
    .parse(req.query);
  res.json(
    await svc.findBookableLearners({
      ...input,
      learnerId: req.user.role === 'LEARNER' ? req.user.learnerId : null,
    })
  );
});

router.get('/scheduling/instructors', requirePermission('scheduling:read'), async (req, res) => {
  res.json(await svc.listInstructors());
});

router.patch('/scheduling/learners/:id/preferred-instructor', requireSelfLearnerOrPermission('scheduling:book'), async (req, res) => {
  const learnerId = id.parse(req.params.id);
  const { instructorId } = z.object({ instructorId: id.nullable() }).parse(req.body);
  res.json(await svc.setPreferredInstructor(learnerId, instructorId));
});

router.get('/availability', requirePermission('scheduling:read'), async (req, res) => {
  const input = z
    .object({
      learnerId: id,
      date: isoDate,
      pickup: queryBool.default(false),
      vehicleKind: z.enum(['CAR', 'SCOOTER']).optional(),
      instructorId: id.optional(),
    })
    .parse(req.query);
  if (req.user.role === 'LEARNER' && input.learnerId !== req.user.learnerId) {
    throw forbidden('Learners can only view availability for themselves.');
  }
  res.json(await svc.availability(input));
});

router.get('/timetable', requirePermission('scheduling:manage', 'fleet:read'), async (req, res) => {
  const { date, vehicleKind, q, view, page, pageSize } = z
    .object({
      date: isoDate.default(todayIST),
      vehicleKind: z.enum(['CAR', 'SCOOTER']).optional(),
      q: z.string().trim().max(60).optional(),
      view: z.enum(['instructors', 'vehicles']).default('instructors'),
      ...paginationFields,
    })
    .parse(req.query);
  res.json(await svc.timetable(date, { vehicleKind, q, view, page, pageSize }));
});

const bookSchema = z.object({
  learnerId: id,
  startsAt: isoDateTime,
  pickup: z.boolean().default(false),
  instructorId: id.optional(),
  vehicleId: id.optional(),
  confirmExtraCharge: z.boolean().default(false),
  allowDark: z.boolean().default(false),
  bookedBy: z.enum(['STAFF', 'LEARNER']).default('STAFF'),
});

function enforceLearnerBookScope(user, input) {
  if (user.role === 'LEARNER') {
    if (input.learnerId !== user.learnerId) {
      throw forbidden('Learners can only book lessons for themselves.');
    }
    input.bookedBy = 'LEARNER';
    input.allowDark = false;
  }
  return input;
}

router.post('/lessons', requirePermission('scheduling:book'), async (req, res) => {
  const input = enforceLearnerBookScope(req.user, bookSchema.parse(req.body));
  res.status(201).json(await svc.bookLesson(input));
});

router.post('/lessons/recurring', requirePermission('scheduling:book'), async (req, res) => {
  const schema = bookSchema.extend({ weeks: z.coerce.number().int().min(2).max(12) });
  const input = enforceLearnerBookScope(req.user, schema.parse(req.body));
  res.status(201).json(await svc.bookRecurringLessons(input));
});

router.post('/lessons/:id/cancel', requirePermission('scheduling:book'), async (req, res) => {
  const lessonId = id.parse(req.params.id);
  const body = z.object({ by: z.enum(['LEARNER', 'SCHOOL']).default('LEARNER') }).parse(req.body ?? {});
  let by = body.by;
  if (req.user.role === 'LEARNER') {
    const { rows } = await query('SELECT learner_id FROM lesson WHERE id = $1', [lessonId]);
    if (!rows.length) throw notFound('Lesson');
    if (rows[0].learner_id !== req.user.learnerId) {
      throw forbidden('Learners can only cancel their own lessons.');
    }
    by = 'LEARNER';
  }
  res.json(await svc.cancelLesson(lessonId, by));
});

router.post('/lessons/:id/no-show', requirePermission('scheduling:manage', 'progress:rate'), async (req, res) => {
  const lessonId = id.parse(req.params.id);
  if (req.user.role === 'INSTRUCTOR') {
    const { rows } = await query('SELECT instructor_id FROM lesson WHERE id = $1', [lessonId]);
    if (rows.length && rows[0].instructor_id !== req.user.instructorId) {
      throw forbidden('Instructors can only mark no-show on their own lessons.');
    }
  }
  res.json(await svc.markNoShow(lessonId));
});

router.get('/learners/:id/lessons', requireSelfLearnerOrPermission('scheduling:read'), async (req, res) => {
  const filters = z
    .object({
      status: z.enum(['BOOKED', 'DONE', 'CANCELLED', 'LATE_CANCEL', 'NO_SHOW']).optional(),
      kind: z.enum(['TRIAL', 'PRACTICAL', 'EXTRA', 'REFRESHER', 'TEST_DAY']).optional(),
      ...paginationFields,
    })
    .parse(req.query);
  res.json(await svc.learnerLessons(id.parse(req.params.id), filters));
});

router.post('/instructors/:id/unavailable', requirePermission('scheduling:manage', 'progress:rate'), async (req, res) => {
  const instructorId = id.parse(req.params.id);
  if (req.user.role === 'INSTRUCTOR' && instructorId !== req.user.instructorId) {
    throw forbidden('Instructors can only mark themselves unavailable.');
  }
  const input = z
    .object({
      date: isoDate.default(todayIST),
      reason: z.enum(['SICK', 'LEAVE']).default('SICK'),
      note: z.string().trim().max(200).optional(),
    })
    .parse(req.body ?? {});
  res.json(await svc.markInstructorUnavailable(instructorId, input));
});

// Manual triggers for the demo (these also run on a timer).
router.post('/scheduling/reminders/run', requirePermission('scheduling:manage'), async (req, res) => {
  res.json({ queued: await svc.queueReminders({ force: true }) });
});

router.post('/scheduling/daylight/refresh', requirePermission('scheduling:manage'), async (req, res) => {
  res.json({ days: await refreshDaylight() });
});

export const jobs = [
  { name: 'daylight', everyMinutes: 360, run: refreshDaylight },
  { name: 'lesson-reminders', everyMinutes: 15, run: () => svc.queueReminders() },
];

export default router;

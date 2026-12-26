import { Router } from 'express';
import { registerConstraintMessages } from '../../errors.js';
import { todayIST } from '../../time.js';
import { id, isoDate, isoDateTime, queryBool, z } from '../../validate.js';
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

router.get('/scheduling/learners', async (req, res) => {
  const { q } = z.object({ q: z.string().trim().max(60).optional() }).parse(req.query);
  res.json(await svc.findBookableLearners(q));
});

router.get('/scheduling/instructors', async (req, res) => {
  res.json(await svc.listInstructors());
});

router.patch('/scheduling/learners/:id/preferred-instructor', async (req, res) => {
  const learnerId = id.parse(req.params.id);
  const { instructorId } = z.object({ instructorId: id.nullable() }).parse(req.body);
  res.json(await svc.setPreferredInstructor(learnerId, instructorId));
});

router.get('/availability', async (req, res) => {
  const input = z
    .object({
      learnerId: id,
      date: isoDate,
      pickup: queryBool.default(false),
      vehicleKind: z.enum(['CAR', 'SCOOTER']).optional(),
      instructorId: id.optional(),
    })
    .parse(req.query);
  res.json(await svc.availability(input));
});

router.get('/timetable', async (req, res) => {
  const { date } = z.object({ date: isoDate.default(todayIST()) }).parse(req.query);
  res.json(await svc.timetable(date));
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

router.post('/lessons', async (req, res) => {
  res.status(201).json(await svc.bookLesson(bookSchema.parse(req.body)));
});

router.post('/lessons/recurring', async (req, res) => {
  const schema = bookSchema.extend({ weeks: z.coerce.number().int().min(2).max(12) });
  res.status(201).json(await svc.bookRecurringLessons(schema.parse(req.body)));
});

router.post('/lessons/:id/cancel', async (req, res) => {
  const lessonId = id.parse(req.params.id);
  const { by } = z.object({ by: z.enum(['LEARNER', 'SCHOOL']).default('LEARNER') }).parse(req.body ?? {});
  res.json(await svc.cancelLesson(lessonId, by));
});

router.post('/lessons/:id/no-show', async (req, res) => {
  res.json(await svc.markNoShow(id.parse(req.params.id)));
});

router.get('/learners/:id/lessons', async (req, res) => {
  res.json(await svc.learnerLessons(id.parse(req.params.id)));
});

router.post('/instructors/:id/unavailable', async (req, res) => {
  const instructorId = id.parse(req.params.id);
  const input = z
    .object({
      date: isoDate.default(todayIST()),
      reason: z.enum(['SICK', 'LEAVE']).default('SICK'),
      note: z.string().trim().max(200).optional(),
    })
    .parse(req.body ?? {});
  res.json(await svc.markInstructorUnavailable(instructorId, input));
});

// Manual triggers for the demo (these also run on a timer).
router.post('/scheduling/reminders/run', async (req, res) => {
  res.json({ queued: await svc.queueReminders({ force: true }) });
});

router.post('/scheduling/daylight/refresh', async (req, res) => {
  res.json({ days: await refreshDaylight() });
});

export const jobs = [
  { name: 'daylight', everyMinutes: 360, run: refreshDaylight },
  { name: 'lesson-reminders', everyMinutes: 15, run: () => svc.queueReminders() },
];

export default router;

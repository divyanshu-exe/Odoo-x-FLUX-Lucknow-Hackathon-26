import { Router } from 'express';
import { query } from '../../db.js';
import { forbidden, HttpError, notFound, registerConstraintMessages } from '../../errors.js';
import { paginationFields } from '../../pagination.js';
import { id, isoDate, isoDateTime, paise, personName, phone, queryBool, z } from '../../validate.js';
import { requireAuth, requirePermission, requireSelfLearnerOrPermission } from '../rbac/middleware.js';
import * as billing from './billing.js';
import * as svc from './service.js';

registerConstraintMessages({
  lost_needs_reason: 'Give a reason when marking an enquiry as lost.',
  ll_needs_number: "Enter the learner's licence number.",
  non_cash_needs_reference: 'Card and UPI payments need a reference (UTR or card slip number).',
  invoice_line_one_per_lesson: 'That lesson is already billed.',
});

const router = Router();

router.get('/courses', requireAuth, async (req, res) => res.json(await svc.listCourses()));

// ---------------------------------------------------------------- enquiries

const enquirySchema = z
  .object({
    fullName: personName,
    phone,
    lang: z.enum(['en', 'mr', 'hi']).default('en'),
    source: z.enum(['CALL', 'MISSED_CALL', 'WALK_IN', 'WHATSAPP', 'WEB', 'REFERRAL']),
    vehicleWanted: z.enum(['CAR', 'SCOOTER']).optional(),
    hasLl: z.boolean().default(false),
    llNumber: z.string().trim().max(30).optional(),
    preferredTime: z.enum(['MORNING', 'AFTERNOON', 'EVENING']).optional(),
    pickupNeeded: z.boolean().default(false),
    wantsWomanInstructor: z.boolean().default(false),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((e) => !e.hasLl || e.llNumber, { path: ['llNumber'], message: "Enter the learner's licence number" })
  .refine((e) => e.source === 'MISSED_CALL' || e.vehicleWanted, { path: ['vehicleWanted'], message: 'Choose car or scooter' });

router.get('/enquiries', requirePermission('enrolment:write'), async (req, res) => {
  const filters = z
    .object({
      status: z.enum(['NEW', 'CONTACTED', 'TRIAL_BOOKED', 'TRIAL_DONE', 'ENROLLED', 'LOST']).optional(),
      stageGroup: z.enum(['OPEN', 'CLOSED']).optional(),
      overdue: queryBool.default(false),
      source: z.enum(['CALL', 'MISSED_CALL', 'WALK_IN', 'WHATSAPP', 'WEB', 'REFERRAL']).optional(),
      vehicleWanted: z.enum(['CAR', 'SCOOTER']).optional(),
      q: z.string().trim().max(60).optional(),
      ...paginationFields,
    })
    .parse(req.query);
  res.json(
    await svc.listEnquiries({
      status: filters.status,
      stageGroup: filters.stageGroup,
      overdueOnly: filters.overdue,
      source: filters.source,
      vehicleWanted: filters.vehicleWanted,
      q: filters.q,
      page: filters.page,
      pageSize: filters.pageSize,
    })
  );
});

router.get('/enquiries/:id', requirePermission('enrolment:write'), async (req, res) => {
  res.json(await svc.getEnquiry(id.parse(req.params.id)));
});

router.post('/enquiries', requirePermission('enrolment:write'), async (req, res) => {
  res.status(201).json(await svc.createEnquiry(enquirySchema.parse(req.body)));
});

router.patch('/enquiries/:id', requirePermission('enrolment:write'), async (req, res) => {
  const input = z
    .object({
      status: z.enum(['NEW', 'CONTACTED', 'LOST']).optional(),
      lostReason: z.string().trim().min(3).max(200).optional(),
      nextFollowupAt: isoDateTime.optional(),
      notes: z.string().trim().max(500).optional(),
      vehicleWanted: z.enum(['CAR', 'SCOOTER']).optional(),
    })
    .refine((e) => e.status !== 'LOST' || e.lostReason, { path: ['lostReason'], message: 'Give a reason' })
    .parse(req.body);
  res.json(await svc.updateEnquiry(id.parse(req.params.id), input));
});

router.post('/enquiries/:id/trial', requirePermission('enrolment:write'), async (req, res) => {
  const input = z.object({ startsAt: isoDateTime, pickup: z.boolean().default(false) }).parse(req.body);
  res.status(201).json(await svc.bookTrial(id.parse(req.params.id), input));
});

// ---------------------------------------------------------------- enrolment

router.get('/eligibility', requirePermission('enrolment:write'), async (req, res) => {
  const { dob } = z.object({ dob: isoDate }).parse(req.query);
  res.json(svc.eligibility(dob));
});

const enrolSchema = z.object({
  enquiryId: id,
  courseCode: z.enum(['TW', 'CAR_L', 'CAR_LIC', 'REFRESHER']),
  dob: isoDate.refine((d) => d > '1920-01-01' && d < new Date().toISOString().slice(0, 10), 'Enter a real date of birth'),
  gender: z.enum(['F', 'M', 'O']),
  address: z.string().trim().min(5, 'Enter the full address').max(300),
  wantsWomanInstructor: z.boolean().default(false),
  parentCanView: z.boolean().default(false),
  guardian: z
    .object({ fullName: personName, phone, relation: z.enum(['FATHER', 'MOTHER', 'GUARDIAN', 'SPOUSE', 'OTHER']) })
    .optional(),
  dlNumber: z
    .string()
    .trim()
    .transform((s) => s.replace(/[\s-]/g, '').toUpperCase())
    .refine((s) => /^[A-Z]{2}[0-9]{13}$/.test(s), 'Driving licence number: 2 letters + 13 digits, e.g. MH1220110012345')
    .optional(),
  consentAccepted: z.literal(true, { errorMap: () => ({ message: 'The learner must accept the terms' }) }),
  signaturePng: z.string().startsWith('data:image/png;base64,', 'Please sign in the box').max(500_000),
});

router.post('/enrolments', requirePermission('enrolment:write'), async (req, res) => {
  res.status(201).json(await svc.enrol(enrolSchema.parse(req.body), req.get('user-agent')));
});

// ---------------------------------------------------------------- learners

router.get('/learners/search', requirePermission('enrolment:read'), async (req, res) => {
  const filters = z
    .object({
      q: z.string().trim().max(60).default(''),
      dueOnly: queryBool.default(false),
      courseCode: z.enum(['TW', 'CAR_L', 'CAR_LIC', 'REFRESHER']).optional(),
      ...paginationFields,
    })
    .parse(req.query);
  res.json(await svc.searchLearners(filters));
});

router.get('/learners/:id/profile', requireSelfLearnerOrPermission('enrolment:read'), async (req, res) => res.json(await svc.learnerProfile(id.parse(req.params.id))));
router.get('/learners/:id/history', requireSelfLearnerOrPermission('enrolment:read'), async (req, res) => {
  const filters = z
    .object({
      type: z.enum(['ENQUIRY', 'ENROLLED', 'LESSON', 'INVOICE', 'PAYMENT']).optional(),
      ...paginationFields,
    })
    .parse(req.query);
  res.json(await svc.learnerHistory(id.parse(req.params.id), filters));
});
router.get('/learners/:id/account', requireSelfLearnerOrPermission('enrolment:read'), async (req, res) => res.json(await billing.learnerAccount(id.parse(req.params.id))));

// ---------------------------------------------------------------- billing

router.get('/invoices/:id', requireAuth, async (req, res) => {
  const invoiceId = id.parse(req.params.id);
  if (req.user.role === 'LEARNER') {
    const { rows } = await query('SELECT learner_id FROM invoice WHERE id = $1', [invoiceId]);
    if (!rows.length) throw notFound('Invoice');
    if (rows[0].learner_id !== req.user.learnerId) {
      throw forbidden('Learners can only view their own invoices.');
    }
  } else if (!req.user.permissions.includes('billing:read')) {
    throw forbidden('Requires permission: billing:read.');
  }
  res.json(await billing.getInvoice(invoiceId));
});

router.post('/payments', requirePermission('billing:write'), async (req, res) => {
  const input = z
    .object({
      learnerId: id,
      amountPaise: paise,
      mode: z.enum(['CASH', 'CARD', 'UPI']),
      reference: z.string().trim().max(40).optional(),
    })
    .refine((p) => p.mode === 'CASH' || p.reference, { path: ['reference'], message: 'Enter the UTR or card slip number' })
    .parse(req.body);
  res.status(201).json(await billing.recordPayment(input));
});

router.get('/dues', requirePermission('billing:read'), async (req, res) => {
  const filters = z
    .object({
      q: z.string().trim().max(60).optional(),
      minDueRupees: z.coerce.number().min(0).default(0),
      ...paginationFields,
    })
    .parse(req.query);
  res.json(
    await billing.dues({
      q: filters.q,
      minDuePaise: Math.round(filters.minDueRupees * 100),
      page: filters.page,
      pageSize: filters.pageSize,
    })
  );
});

router.post('/billing/run', requirePermission('billing:write'), async (req, res) => res.json({ billed: await billing.billUsedLessons() }));

// ---------------------------------------------------------------- httpSMS webhook

// An Android phone running httpSMS posts here when someone gives a missed call.
router.post('/webhooks/httpsms/missed-call', async (req, res) => {
  if (process.env.WEBHOOK_KEY && req.query.key !== process.env.WEBHOOK_KEY) throw new HttpError(401, 'Bad webhook key');
  const event = z
    .object({ type: z.string(), data: z.object({ contact: z.string() }).passthrough() })
    .parse(req.body);
  if (event.type !== 'message.call.missed') return res.json({ ignored: true });
  const caller = phone.parse(event.data.contact);
  const enquiry = await svc.createEnquiry({
    fullName: `Caller ${caller}`, phone: caller, source: 'MISSED_CALL', lang: 'en',
    hasLl: false, pickupNeeded: false, wantsWomanInstructor: false,
  });
  res.status(201).json({ enquiryId: enquiry.id });
});

export const jobs = [{ name: 'bill-used-lessons', everyMinutes: 10, run: billing.billUsedLessons }];

export default router;

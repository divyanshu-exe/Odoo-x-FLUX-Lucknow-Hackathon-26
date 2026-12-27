import { Router } from 'express';
import { query } from '../../db.js';
import { HttpError, forbidden, notFound, registerConstraintMessages } from '../../errors.js';
import { signToken, verifyToken } from '../../tokens.js';
import { id, isoDate, isoDateTime, paise, z } from '../../validate.js';
import { requireWebhookKey } from '../../webhooks.js';
import { requirePermission } from '../rbac/middleware.js';
import { dashboard } from './dashboard.js';
import * as fines from './fines.js';
import * as fleet from './fleet.js';
import * as outbox from './outbox.js';

registerConstraintMessages({
  one_open_trip_per_vehicle: 'This vehicle is already out on a trip. Return it first.',
  traffic_fine_challan_no_key: 'This challan is already recorded.',
  vehicle_document_vehicle_id_kind_key: 'This document already exists.',
});

const router = Router();
const vehicleId = (req) => id.parse(req.params.id);

// Instructors log checks and trips under their own name only. A login whose
// instructor profile was unlinked cannot log anything.
function ownInstructorId(user) {
  if (!user.instructorId) throw forbidden('Your sign-in is not linked to an instructor profile. Ask the owner to link it in Users & Access.');
  return user.instructorId;
}

// ---------------------------------------------------------------- fleet

router.get('/fleet/vehicles', requirePermission('fleet:read'), async (req, res) => res.json(await fleet.overview()));
router.get('/fleet/incidents', requirePermission('fleet:read'), async (req, res) => res.json(await fleet.listIncidents()));
router.get('/fleet/trips/open', requirePermission('fleet:read'), async (req, res) => res.json(await fleet.openTrips()));

router.post('/fleet/vehicles/:id/daily-check', requirePermission('fleet:check'), async (req, res) => {
  const input = z
    .object({
      instructorId: id.optional(),
      startsOk: z.boolean(),
      dualBrakeOk: z.boolean(),
      lightsOk: z.boolean(),
      tyresOk: z.boolean(),
      notes: z.string().trim().max(300).optional(),
      includeTomorrow: z.boolean().default(false),
    })
    .parse(req.body);
  if (req.user.role === 'INSTRUCTOR') input.instructorId = ownInstructorId(req.user);
  res.status(201).json(await fleet.dailyCheck(vehicleId(req), input));
});

router.post('/fleet/vehicles/:id/incidents', requirePermission('fleet:check'), async (req, res) => {
  const input = z
    .object({
      kind: z.enum(['WONT_START', 'BREAKDOWN', 'ACCIDENT', 'DAMAGE']),
      notes: z.string().trim().max(300).optional(),
      includeTomorrow: z.boolean().default(false),
    })
    .parse(req.body);
  res.status(201).json(await fleet.reportIncident(vehicleId(req), input));
});

router.post('/fleet/incidents/:id/resolve', requirePermission('fleet:manage'), async (req, res) => {
  const { costPaise } = z.object({ costPaise: z.coerce.number().int().min(0).max(50_000_000).default(0) }).parse(req.body ?? {});
  res.json(await fleet.resolveIncident(id.parse(req.params.id), { costPaise }));
});

router.put('/fleet/vehicles/:id/documents/:kind', requirePermission('fleet:manage'), async (req, res) => {
  const kind = z.enum(['RC', 'INSURANCE', 'PUC', 'FITNESS', 'TAX']).parse(req.params.kind);
  const input = z.object({ number: z.string().trim().max(40).optional(), validTill: isoDate }).parse(req.body);
  res.json(await fleet.saveDocument(vehicleId(req), kind, input));
});

router.post('/fleet/vehicles/:id/fuel', requirePermission('fleet:manage'), async (req, res) => {
  const input = z
    .object({
      litres: z.coerce.number().positive().max(80, 'More than a full tank?'),
      amountPaise: paise,
      odometerKm: z.coerce.number().int().min(0).max(2_000_000),
    })
    .parse(req.body);
  res.status(201).json(await fleet.addFuel(vehicleId(req), input));
});

router.post('/fleet/vehicles/:id/services', requirePermission('fleet:manage'), async (req, res) => {
  const input = z
    .object({
      doneOn: isoDate,
      odometerKm: z.coerce.number().int().min(0),
      work: z.string().trim().min(3).max(200),
      costPaise: z.coerce.number().int().min(0),
      nextDueKm: z.coerce.number().int().positive().optional(),
      nextDueOn: isoDate.optional(),
    })
    .parse(req.body);
  res.status(201).json(await fleet.addService(vehicleId(req), input));
});

router.post('/fleet/vehicles/:id/trips', requirePermission('fleet:check'), async (req, res) => {
  const input = z.object({ instructorId: id, purpose: z.enum(['GARAGE', 'FUEL', 'TEST_DAY', 'OTHER']) }).parse(req.body);
  if (req.user.role === 'INSTRUCTOR') input.instructorId = ownInstructorId(req.user);
  res.status(201).json(await fleet.startTrip(vehicleId(req), input));
});

router.post('/fleet/trips/:id/return', requirePermission('fleet:check'), async (req, res) => {
  const usageId = id.parse(req.params.id);
  if (req.user.role === 'INSTRUCTOR') {
    const { rows } = await query(
      'SELECT i.id AS instructor_id FROM vehicle_usage u LEFT JOIN instructor i ON i.person_id = u.driver_person_id WHERE u.id = $1',
      [usageId]
    );
    if (!rows.length) throw notFound('Trip');
    if (rows[0].instructor_id !== ownInstructorId(req.user)) throw forbidden('Instructors can only return their own trips.');
  }
  res.json(await fleet.endTrip(usageId));
});

router.post('/fleet/papers/check', requirePermission('fleet:manage'), async (req, res) => res.json({ changed: await fleet.enforcePapers() }));

// ---------------------------------------------------------------- fines

router.get('/fines', requirePermission('fines:manage'), async (req, res) => res.json(await fines.listFines()));
router.get('/fines/sample-sms', requirePermission('fines:manage'), async (req, res) => res.json(await fines.sampleSms()));

router.post('/fines/parse-sms', requirePermission('fines:manage'), async (req, res) => {
  const { text } = z.object({ text: z.string().trim().min(20).max(1000) }).parse(req.body);
  const parsed = fines.parseChallanSms(text);
  res.status(201).json(await fines.addFine({ ...parsed, source: 'SMS', rawText: text }));
});

router.post('/fines', requirePermission('fines:manage'), async (req, res) => {
  const input = z
    .object({
      vehicleId: id,
      challanNo: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,30}$/, 'Letters and digits only'),
      amountPaise: paise,
      offenceAt: isoDateTime.refine((s) => new Date(s) <= new Date(), 'The offence time cannot be in the future'),
      offence: z.string().trim().max(100).optional(),
    })
    .parse(req.body);
  res.status(201).json(await fines.addFine({ ...input, source: 'MANUAL' }));
});

// httpSMS forwards SMS received on the school's phone; challan messages become fines.
router.post('/webhooks/httpsms/sms', requireWebhookKey, async (req, res) => {
  const event = z.object({ type: z.string().max(100), data: z.object({ content: z.string().max(2000) }).passthrough() }).parse(req.body);
  if (!/challan/i.test(event.data.content)) return res.json({ ignored: true });
  const parsed = fines.parseChallanSms(event.data.content);
  res.status(201).json(await fines.addFine({ ...parsed, source: 'SMS', rawText: event.data.content }));
});

// ---------------------------------------------------------------- messages

router.get('/messages', requirePermission('messages:manage'), async (req, res) => {
  const { status } = z.object({ status: z.enum(['QUEUED', 'SENT', 'FAILED']).optional() }).parse(req.query);
  res.json(await outbox.listMessages({ status }));
});

router.post('/messages/:id/sent', requirePermission('messages:manage'), async (req, res) => res.json(await outbox.markSent(id.parse(req.params.id))));

// ---------------------------------------------------------------- owner dashboard

const period = z.enum(['today', 'week', 'month']).default('month');

router.get('/dashboard', requirePermission('dashboard:view'), async (req, res) => {
  res.json(await dashboard(period.parse(req.query.period)));
});

// Read-only share link for the accountant or a partner, valid 24 hours.
router.post('/dashboard/share', requirePermission('dashboard:view'), async (req, res) => {
  const p = period.parse(req.body?.period);
  res.json({ path: `/share/${signToken({ s: 'dashboard', p }, 24 * 3600)}`, expiresInHours: 24 });
});

router.get('/public/dashboard/:token', async (req, res) => {
  const payload = verifyToken(req.params.token);
  if (!payload || payload.s !== 'dashboard') throw new HttpError(401, 'This link is invalid or has expired.');
  res.json(await dashboard(payload.p));
});

export const jobs = [
  { name: 'enforce-papers', everyMinutes: 60, run: () => fleet.enforcePapers() },
  // Only scheduled when an httpSMS phone is configured; otherwise staff send via WhatsApp.
  { name: 'httpsms-sender', everyMinutes: 1, run: outbox.sendQueued, enabled: outbox.gatewayConfigured },
];

export default router;

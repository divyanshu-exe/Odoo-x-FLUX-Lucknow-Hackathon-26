import { Router } from 'express';
import { registerConstraintMessages } from '../../errors.js';
import { paginationFields } from '../../pagination.js';
import { id, isoDate, personName, phone, queryBool, z } from '../../validate.js';
import { ROLES, recordAudit, requireAuth, requirePermission } from './middleware.js';
import * as svc from './service.js';

registerConstraintMessages({
  app_user_username_key: 'That username is already taken.',
  app_user_phone_key: 'An account with this phone number already exists.',
  app_user_email_key: 'An account with this email already exists.',
  app_user_instructor_id_key: 'That instructor already has a user account.',
  app_user_learner_id_key: 'That learner already has a user account.',
  role_link_check: 'Instructor or learner link does not match the selected role.',
});

const router = Router();

// ---------------------------------------------------------------- authentication

router.post('/auth/login', async (req, res) => {
  const input = z
    .object({
      identifier: z.string().trim().min(2, 'Enter username, phone, or email').max(80),
      password: z.string().min(4, 'Enter your password').max(120),
      expectedRole: z.enum(ROLES).optional(),
    })
    .parse(req.body);
  res.json(await svc.login({ ...input, ip: req.ip }));
});

router.post('/auth/activate-learner', async (req, res) => {
  const input = z
    .object({
      phone,
      dob: isoDate,
      username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/, '3–40 lowercase letters, digits, ., _ or -'),
      password: z.string().min(6, 'Minimum 6 characters').max(120),
    })
    .parse(req.body);
  res.status(201).json(await svc.activateLearner({ ...input, ip: req.ip }));
});

router.post('/auth/change-password', requireAuth, async (req, res) => {
  const input = z
    .object({
      currentPassword: z.string().min(4, 'Enter your current password').max(120),
      newPassword: z.string().min(6, 'Minimum 6 characters').max(120),
    })
    .parse(req.body);
  res.json(await svc.changePassword(req.user, { ...input, ip: req.ip }));
});

router.patch('/auth/avatar', requireAuth, async (req, res) => {
  const { avatarUrl } = z
    .object({
      avatarUrl: z
        .string()
        .regex(/^data:image\/(png|jpeg|jpg|webp);base64,/, 'Upload a PNG, JPEG, or WebP image')
        .max(700_000, 'Image is too large (max ~500 KB after resize)')
        .nullable(),
    })
    .parse(req.body);
  res.json(await svc.updateAvatar(req.user, avatarUrl, req.ip));
});

router.post('/auth/logout', requireAuth, async (req, res) => {
  await recordAudit({
    userId: req.user.id,
    actorRole: req.user.role,
    action: 'LOGOUT',
    target: req.user.username,
    allowed: true,
    ip: req.ip,
  });
  res.json({ ok: true });
});

router.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// ---------------------------------------------------------------- RBAC administration (Owner only)

router.get('/rbac/users', requirePermission('rbac:manage'), async (req, res) => {
  const filters = z
    .object({
      role: z.enum(ROLES).optional(),
      isActive: queryBool.optional(),
      q: z.string().trim().max(60).optional(),
      ...paginationFields,
    })
    .parse(req.query);
  res.json(await svc.listUsers(filters));
});

router.get('/rbac/entities', requirePermission('rbac:manage'), async (req, res) => {
  res.json(await svc.listLinkableEntities());
});

router.post('/rbac/users', requirePermission('rbac:manage'), async (req, res) => {
  const input = z
    .object({
      username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/, '3–40 lowercase letters, digits, ., _ or -'),
      fullName: personName,
      phone: phone.optional(),
      email: z.string().trim().email('Enter a valid email').optional(),
      password: z.string().min(6, 'Minimum 6 characters').max(120),
      role: z.enum(ROLES),
      instructorId: id.nullable().optional(),
      learnerId: id.nullable().optional(),
    })
    .parse(req.body);
  res.status(201).json(await svc.createUser(req.user, input, req.ip));
});

router.patch('/rbac/users/:id', requirePermission('rbac:manage'), async (req, res) => {
  const userId = id.parse(req.params.id);
  const input = z
    .object({
      role: z.enum(ROLES).optional(),
      isActive: z.boolean().optional(),
      instructorId: id.nullable().optional(),
      learnerId: id.nullable().optional(),
      password: z.string().min(6, 'Minimum 6 characters').max(120).optional(),
    })
    .parse(req.body);
  res.json(await svc.updateUser(req.user, userId, input, req.ip));
});

router.get('/rbac/roles', requirePermission('rbac:manage'), async (req, res) => {
  res.json(await svc.listRolesAndPermissions());
});

router.put('/rbac/roles/:role/permissions', requirePermission('rbac:manage'), async (req, res) => {
  const role = z.enum(ROLES).parse(req.params.role);
  const { permissions } = z.object({ permissions: z.array(z.string().trim().min(3).max(60)) }).parse(req.body);
  res.json(await svc.setRolePermissions(req.user, role, permissions, req.ip));
});

router.get('/rbac/audit', requirePermission('rbac:manage'), async (req, res) => {
  const filters = z
    .object({
      limit: z.coerce.number().int().min(1).max(200).default(50),
      allowed: queryBool.optional(),
      action: z.string().trim().max(40).optional(),
      q: z.string().trim().max(60).optional(),
      ...paginationFields,
    })
    .parse(req.query);
  res.json(await svc.listAuditLog(filters));
});

export default router;

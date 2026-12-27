import { query } from '../../db.js';
import { forbidden, unauthorized } from '../../errors.js';
import { verifyToken } from '../../tokens.js';

export const ROLES = ['OWNER', 'STAFF', 'INSTRUCTOR', 'LEARNER'];

export async function recordAudit({ userId = null, actorRole = null, action, target = null, allowed = true, ip = null, meta = null }) {
  try {
    await query(
      `INSERT INTO rbac_audit_log (user_id, actor_role, action, target, allowed, ip_address, meta)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [userId, actorRole, action, target, allowed, ip, meta ? JSON.stringify(meta) : null]
    );
  } catch {
    // Audit logging should never crash request handling.
  }
}

// session: the verified sign-in token's payload. The user is returned only if
// that session is still open: not signed out, and no password change since.
export async function loadUserWithPermissions(userId, session = null) {
  const { rows } = await query(
    `SELECT u.id, u.username, u.full_name, u.phone, u.email, u.role,
            u.instructor_id, u.learner_id, u.is_active, u.last_login_at, u.session_version,
            EXISTS (SELECT 1 FROM revoked_token t WHERE t.jti = $2) AS revoked,
            coalesce(array_agg(rp.permission ORDER BY rp.permission) FILTER (WHERE rp.permission IS NOT NULL), '{}') AS permissions
     FROM app_user u
     LEFT JOIN rbac_role_permission rp ON rp.role = u.role
     WHERE u.id = $1
     GROUP BY u.id`,
    [userId, session?.jti ?? null]
  );
  const u = rows[0];
  if (!u || !u.is_active) return null;
  if (session && (u.revoked || session.sv !== u.session_version)) return null;
  return {
    id: u.id,
    username: u.username,
    fullName: u.full_name,
    phone: u.phone,
    email: u.email,
    role: u.role,
    instructorId: u.instructor_id,
    learnerId: u.learner_id,
    isActive: u.is_active,
    lastLoginAt: u.last_login_at,
    permissions: u.permissions,
  };
}

/** Populate req.user when a valid Bearer token is present; does not block public routes. */
export async function attachUser(req, _res, next) {
  const header = req.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : req.get('x-auth-token')?.trim();
  if (!token) return next();

  const payload = verifyToken(token);
  if (!payload || payload.s !== 'auth' || !payload.uid || !payload.jti) return next();

  const user = await loadUserWithPermissions(payload.uid, payload);
  if (user) {
    req.user = user;
    req.auth = payload;
  }
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) throw unauthorized();
  next();
}

/** Require at least one of the listed permissions. */
export function requirePermission(...permissions) {
  return (req, _res, next) => {
    if (!req.user) throw unauthorized();
    const ok = permissions.some((p) => req.user.permissions.includes(p));
    if (!ok) {
      void recordAudit({
        userId: req.user.id,
        actorRole: req.user.role,
        action: 'ACCESS_DENIED',
        target: `${req.method} ${req.originalUrl}`,
        allowed: false,
        ip: req.ip,
        meta: { required: permissions },
      });
      throw forbidden(`Requires permission: ${permissions.join(' or ')}.`);
    }
    next();
  };
}

/**
 * Learners may access only their own learnerId; non-learners need `permission`.
 * Prevents a logged-in learner from reading or modifying another learner's data.
 */
export function requireSelfLearnerOrPermission(permission, getLearnerId = (req) => Number(req.params.id)) {
  return (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (req.user.role === 'LEARNER') {
      const targetId = getLearnerId(req);
      if (req.user.learnerId && targetId === req.user.learnerId) {
        return next();
      }
      void recordAudit({
        userId: req.user.id,
        actorRole: req.user.role,
        action: 'ACCESS_DENIED',
        target: `${req.method} ${req.originalUrl}`,
        allowed: false,
        ip: req.ip,
        meta: { targetLearnerId: targetId, ownLearnerId: req.user.learnerId },
      });
      throw forbidden('Learners can only access their own records.');
    }
    if (!req.user.permissions.includes(permission)) {
      void recordAudit({
        userId: req.user.id,
        actorRole: req.user.role,
        action: 'ACCESS_DENIED',
        target: `${req.method} ${req.originalUrl}`,
        allowed: false,
        ip: req.ip,
        meta: { required: [permission] },
      });
      throw forbidden(`Requires permission: ${permission}.`);
    }
    next();
  };
}

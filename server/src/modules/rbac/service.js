import crypto from 'node:crypto';
import { query, withTransaction } from '../../db.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../../errors.js';
import { failureCounter, failureLimit, networkKey } from '../../rateLimit.js';
import { signToken } from '../../tokens.js';
import { loadUserWithPermissions, recordAudit, ROLES } from './middleware.js';
import { hashForUnknownAccount, hashPassword, verifyPassword } from './password.js';

const AUTH_TTL_SECONDS = 7 * 24 * 3600;

// Brute-force limits. Only failures count.
// - The tight limit is per account AND network: someone guessing your password
//   only locks themselves out, not you on your own phone or desk.
// - A much higher per-account limit stops guessing spread over many networks.
// - A per-network limit stops one network from trying password after password
//   on many accounts. Accounts that already signed in from that network are
//   exempt, so one person on the school Wi-Fi cannot lock everyone else out.
const MINUTE = 60_000;
const inMinutes = (m) => `${m} minute${m === 1 ? '' : 's'}`;
const tooMany = (what) => (m) => `Too many ${what}. Try again in ${inMinutes(m)}.`;
const signIn = {
  pair: failureLimit(8, 15 * MINUTE, tooMany('wrong passwords for this account')),
  account: failureLimit(100, 60 * MINUTE, tooMany('wrong passwords for this account')),
  network: failureLimit(50, 15 * MINUTE, tooMany('failed sign-ins from this network')),
};
const knownNetworks = failureCounter(30 * 24 * 60 * MINUTE); // account|network pairs that signed in
// Phone + date of birth is all it takes to claim a learner's account, so few tries.
const activation = {
  pair: failureLimit(5, 60 * MINUTE, tooMany('attempts for this phone number')),
  phone: failureLimit(20, 60 * MINUTE, tooMany('attempts for this phone number')),
  network: failureLimit(30, 60 * MINUTE, tooMany('attempts from this network')),
};
const passwordChange = {
  pair: failureLimit(5, 15 * MINUTE, tooMany('wrong current passwords')),
  user: failureLimit(20, 60 * MINUTE, tooMany('wrong current passwords')),
};

// A sign-in token. sv ends it when the password changes, jti lets sign-out end just this one.
const sessionToken = (user, sessionVersion) =>
  signToken({ s: 'auth', uid: user.id, role: user.role, sv: sessionVersion, jti: crypto.randomUUID() }, AUTH_TTL_SECONDS);
const ROLE_NAMES = {
  OWNER: 'Owner',
  STAFF: 'Front Desk Staff',
  INSTRUCTOR: 'Instructor',
  LEARNER: 'Learner',
};

export const ALL_PERMISSIONS = [
  { key: 'scheduling:read', group: 'Scheduling', label: 'View availability and bookable learners' },
  { key: 'scheduling:book', group: 'Scheduling', label: 'Book and cancel lessons' },
  { key: 'scheduling:manage', group: 'Scheduling', label: 'View full timetable, mark no-show / sick, run reminders' },
  { key: 'enrolment:read', group: 'Front desk', label: 'Search learners and view profiles / accounts' },
  { key: 'enrolment:write', group: 'Front desk', label: 'Manage enquiries, book trials, and enrol learners' },
  { key: 'billing:read', group: 'Billing', label: 'View invoices and payment dues' },
  { key: 'billing:write', group: 'Billing', label: 'Record payments and run lesson billing' },
  { key: 'progress:read', group: 'Learning', label: 'View learner skill progress and rating sheets' },
  { key: 'progress:rate', group: 'Learning', label: 'Rate lesson skills and mark lessons done' },
  { key: 'progress:practice', group: 'Learning', label: 'Take and submit LL practice mock tests' },
  { key: 'progress:parent_link', group: 'Learning', label: 'Create shareable parent progress links' },
  { key: 'licence:read', group: 'Licence', label: 'View licence timeline board' },
  { key: 'licence:manage', group: 'Licence', label: 'Update licence stages, book RTO tests, record results' },
  { key: 'fleet:read', group: 'Fleet', label: 'View vehicles, incidents, and open trips' },
  { key: 'fleet:check', group: 'Fleet', label: 'Submit daily checks, report breakdowns, log trips' },
  { key: 'fleet:manage', group: 'Fleet', label: 'Resolve incidents, renew papers, log fuel and services' },
  { key: 'fines:manage', group: 'Fleet', label: 'View and log traffic e-challan fines' },
  { key: 'messages:manage', group: 'Messages', label: 'View SMS / WhatsApp outbox and mark messages sent' },
  { key: 'dashboard:view', group: 'Owner', label: 'View owner financial dashboard and create share links' },
  { key: 'rbac:manage', group: 'Administration', label: 'Manage users, roles, permissions, and audit log' },
];

export async function login({ identifier, password, expectedRole = null, ip }) {
  const net = networkKey(ip);
  const normalized = identifier.trim().toLowerCase();
  const { rows } = await query(
    `SELECT id, password_hash, is_active, role, session_version
     FROM app_user
     WHERE lower(username) = $1 OR phone = $2 OR lower(email) = $1
     LIMIT 1`,
    [normalized, identifier.trim()]
  );
  const account = rows[0];
  // One set of counters per account, whether it is named by username, phone or email.
  const accountKey = account ? `user:${account.id}` : `name:${normalized}`;
  const pairKey = `${accountKey}|${net}`;
  signIn.pair.check(pairKey);
  signIn.account.check(accountKey);
  if (!knownNetworks.count(pairKey)) signIn.network.check(net);
  const passwordOk = await verifyPassword(password, account?.password_hash ?? (await hashForUnknownAccount()));
  if (!account || !passwordOk) {
    signIn.pair.fail(pairKey);
    signIn.account.fail(accountKey);
    signIn.network.fail(net);
    await recordAudit({ action: 'LOGIN_FAILED', target: normalized, allowed: false, ip });
    throw unauthorized('Invalid username/phone or password.');
  }
  signIn.pair.clear(pairKey);
  knownNetworks.add(pairKey);
  if (!account.is_active) {
    await recordAudit({ userId: account.id, actorRole: account.role, action: 'LOGIN_DISABLED', target: normalized, allowed: false, ip });
    throw unauthorized('This account is disabled. Contact the school owner.');
  }
  if (expectedRole && account.role !== expectedRole) {
    await recordAudit({
      userId: account.id,
      actorRole: account.role,
      action: 'LOGIN_ROLE_MISMATCH',
      target: normalized,
      allowed: false,
      ip,
      meta: { expectedRole, actualRole: account.role },
    });
    throw forbidden(
      `This account is registered under the ${ROLE_NAMES[account.role] ?? account.role} role, not ${ROLE_NAMES[expectedRole] ?? expectedRole}.`
    );
  }

  await query('UPDATE app_user SET last_login_at = now() WHERE id = $1', [account.id]);
  const user = await loadUserWithPermissions(account.id);
  const token = sessionToken(user, account.session_version);
  await recordAudit({ userId: user.id, actorRole: user.role, action: 'LOGIN', target: user.username, allowed: true, ip });
  return { token, user };
}

export async function activateLearner({ phone, dob, username, password, ip }) {
  const net = networkKey(ip);
  const pairKey = `${phone}|${net}`;
  activation.pair.check(pairKey);
  activation.phone.check(phone);
  activation.network.check(net);
  const { rows: found } = await query(
    `SELECT ln.id AS learner_id, p.full_name, p.phone
     FROM learner ln
     JOIN person p ON p.id = ln.person_id
     WHERE p.phone = $1 AND p.dob = $2::date
     LIMIT 1`,
    [phone, dob]
  );
  const learner = found[0];
  if (!learner) {
    activation.pair.fail(pairKey);
    activation.phone.fail(phone);
    activation.network.fail(net);
    await recordAudit({ action: 'LEARNER_ACTIVATE_FAILED', target: phone, allowed: false, ip });
    throw badRequest('No enrolled learner matches that phone number and date of birth.');
  }
  activation.pair.clear(pairKey);

  const existing = await query('SELECT id FROM app_user WHERE learner_id = $1', [learner.learner_id]);
  if (existing.rows.length) {
    throw conflict('This learner already has an active portal account. Please sign in.');
  }

  const { rows } = await query(
    `INSERT INTO app_user (username, full_name, phone, password_hash, role, learner_id)
     VALUES ($1, $2, $3, $4, 'LEARNER', $5)
     RETURNING id, session_version`,
    [username.toLowerCase(), learner.full_name, learner.phone, await hashPassword(password), learner.learner_id]
  );
  const user = await loadUserWithPermissions(rows[0].id);
  const token = sessionToken(user, rows[0].session_version);
  await recordAudit({
    userId: user.id,
    actorRole: user.role,
    action: 'LEARNER_ACTIVATED',
    target: user.username,
    allowed: true,
    ip,
  });
  return { token, user };
}

// Also ends every other session of this user (a stolen token stops working)
// and returns a fresh token, so the person changing it stays signed in here.
export async function changePassword(actor, { currentPassword, newPassword, ip }) {
  const userKey = `user:${actor.id}`;
  const pairKey = `${userKey}|${networkKey(ip)}`;
  passwordChange.pair.check(pairKey);
  passwordChange.user.check(userKey);
  const { rows } = await query('SELECT id, password_hash FROM app_user WHERE id = $1', [actor.id]);
  const account = rows[0];
  if (!account || !(await verifyPassword(currentPassword, account.password_hash))) {
    passwordChange.pair.fail(pairKey);
    passwordChange.user.fail(userKey);
    throw unauthorized('Current password is incorrect.');
  }
  passwordChange.pair.clear(pairKey);
  const { rows: updated } = await query(
    'UPDATE app_user SET password_hash = $2, session_version = session_version + 1 WHERE id = $1 RETURNING session_version',
    [actor.id, await hashPassword(newPassword)]
  );
  await recordAudit({
    userId: actor.id,
    actorRole: actor.role,
    action: 'PASSWORD_CHANGED',
    target: actor.username,
    allowed: true,
    ip,
  });
  return { ok: true, token: sessionToken(actor, updated[0].session_version) };
}

// Sign-out: this token stops working now instead of when it expires.
export async function endSession(session) {
  await query(
    'INSERT INTO revoked_token (jti, expires_at) VALUES ($1, to_timestamp($2)) ON CONFLICT (jti) DO NOTHING',
    [session.jti, session.exp]
  );
}

// Expired tokens fail on their own, so their sign-out records can go.
export async function purgeRevokedTokens() {
  const { rowCount } = await query('DELETE FROM revoked_token WHERE expires_at < now()');
  return rowCount;
}

export async function listUsers() {
  const { rows } = await query(
    `SELECT u.id, u.username, u.full_name, u.phone, u.email, u.role,
            u.instructor_id, u.learner_id, u.is_active, u.last_login_at, u.created_at,
            ip.full_name AS instructor_name, lp.full_name AS learner_name
     FROM app_user u
     LEFT JOIN instructor i ON i.id = u.instructor_id
     LEFT JOIN person ip ON ip.id = i.person_id
     LEFT JOIN learner ln ON ln.id = u.learner_id
     LEFT JOIN person lp ON lp.id = ln.person_id
     ORDER BY CASE u.role WHEN 'OWNER' THEN 1 WHEN 'STAFF' THEN 2 WHEN 'INSTRUCTOR' THEN 3 ELSE 4 END, u.full_name`
  );
  return rows;
}

export async function listLinkableEntities() {
  const [instructors, learners] = await Promise.all([
    query(
      `SELECT i.id, p.full_name AS name
       FROM instructor i JOIN person p ON p.id = i.person_id
       WHERE i.active ORDER BY p.full_name`
    ),
    query(
      `SELECT ln.id, p.full_name AS name, p.phone
       FROM learner ln JOIN person p ON p.id = ln.person_id
       ORDER BY p.full_name`
    ),
  ]);
  return { instructors: instructors.rows, learners: learners.rows };
}

export async function createUser(actor, input, ip) {
  if (input.role === 'INSTRUCTOR' && !input.instructorId) {
    throw badRequest('Link an instructor profile for INSTRUCTOR accounts.');
  }
  if (input.role === 'LEARNER' && !input.learnerId) {
    throw badRequest('Link a learner profile for LEARNER accounts.');
  }
  const instructorId = input.role === 'INSTRUCTOR' ? input.instructorId : null;
  const learnerId = input.role === 'LEARNER' ? input.learnerId : null;

  const { rows } = await query(
    `INSERT INTO app_user (username, full_name, phone, email, password_hash, role, instructor_id, learner_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, username, full_name, phone, email, role, instructor_id, learner_id, is_active, created_at`,
    [
      input.username.toLowerCase(),
      input.fullName,
      input.phone ?? null,
      input.email?.toLowerCase() ?? null,
      await hashPassword(input.password),
      input.role,
      instructorId,
      learnerId,
    ]
  );
  await recordAudit({
    userId: actor.id,
    actorRole: actor.role,
    action: 'USER_CREATED',
    target: rows[0].username,
    allowed: true,
    ip,
    meta: { role: input.role },
  });
  return rows[0];
}

export async function updateUser(actor, userId, input, ip) {
  const existing = await query('SELECT * FROM app_user WHERE id = $1', [userId]);
  const target = existing.rows[0];
  if (!target) throw notFound('User');

  if (actor.id === userId) {
    if (input.isActive === false) throw badRequest('You cannot deactivate your own account.');
    if (input.role && input.role !== 'OWNER') throw badRequest('You cannot remove your own OWNER role.');
  }

  const nextRole = input.role ?? target.role;
  const nextInstructorId = nextRole === 'INSTRUCTOR' ? (input.instructorId !== undefined ? input.instructorId : target.instructor_id) : null;
  const nextLearnerId = nextRole === 'LEARNER' ? (input.learnerId !== undefined ? input.learnerId : target.learner_id) : null;
  if (nextRole === 'INSTRUCTOR' && !nextInstructorId) throw badRequest('Link an instructor profile for INSTRUCTOR accounts.');
  if (nextRole === 'LEARNER' && !nextLearnerId) throw badRequest('Link a learner profile for LEARNER accounts.');

  // A new password from the owner also ends the user's open sessions.
  const { rows } = await query(
    `UPDATE app_user
     SET role = $2,
         is_active = $3,
         instructor_id = $4,
         learner_id = $5,
         password_hash = COALESCE($6, password_hash),
         session_version = session_version + CASE WHEN $6::text IS NULL THEN 0 ELSE 1 END
     WHERE id = $1
     RETURNING id, username, full_name, phone, email, role, instructor_id, learner_id, is_active, last_login_at`,
    [
      userId,
      nextRole,
      input.isActive ?? target.is_active,
      nextInstructorId,
      nextLearnerId,
      input.password ? await hashPassword(input.password) : null,
    ]
  );

  await recordAudit({
    userId: actor.id,
    actorRole: actor.role,
    action: 'USER_UPDATED',
    target: target.username,
    allowed: true,
    ip,
    meta: { role: nextRole, isActive: rows[0].is_active, passwordReset: Boolean(input.password) },
  });
  return rows[0];
}

export async function listRolesAndPermissions() {
  const { rows } = await query('SELECT role, permission FROM rbac_role_permission ORDER BY role, permission');
  const map = Object.fromEntries(ROLES.map((r) => [r, []]));
  for (const r of rows) {
    if (map[r.role]) map[r.role].push(r.permission);
  }
  return { roles: ROLES, catalog: ALL_PERMISSIONS, rolePermissions: map };
}

export async function setRolePermissions(actor, role, permissions, ip) {
  if (!ROLES.includes(role)) throw badRequest('Unknown role.');
  const validKeys = new Set(ALL_PERMISSIONS.map((p) => p.key));
  const clean = [...new Set(permissions)].filter((p) => validKeys.has(p));
  if (role === 'OWNER' && !clean.includes('rbac:manage')) {
    throw badRequest('OWNER must keep the rbac:manage permission so you cannot lock yourself out.');
  }

  await withTransaction(async (db) => {
    await db.query('DELETE FROM rbac_role_permission WHERE role = $1', [role]);
    for (const perm of clean) {
      await db.query('INSERT INTO rbac_role_permission (role, permission) VALUES ($1, $2)', [role, perm]);
    }
    await recordAudit({
      userId: actor.id,
      actorRole: actor.role,
      action: 'ROLE_PERMISSIONS_UPDATED',
      target: role,
      allowed: true,
      ip,
      meta: { count: clean.length, permissions: clean },
    });
  });

  return { role, permissions: clean };
}

export async function listAuditLog(limit = 50) {
  const { rows } = await query(
    `SELECT a.id, a.action, a.target, a.allowed, a.actor_role, a.ip_address, a.meta, a.created_at,
            u.username, u.full_name
     FROM rbac_audit_log a
     LEFT JOIN app_user u ON u.id = a.user_id
     ORDER BY a.created_at DESC
     LIMIT $1`,
    [limit]
  );
  return rows;
}

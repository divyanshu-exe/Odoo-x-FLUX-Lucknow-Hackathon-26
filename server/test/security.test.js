// Security regression tests: sign-in tokens, brute force, who may see whose
// data, webhooks, HTTP headers and input limits.
//
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/firstgear_test npm run test:security
//
// The test database is wiped and loaded with the demo data first, so it must
// be a separate database: the tests refuse to run against DATABASE_URL or a
// database named "firstgear".
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const serverDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_DB = process.env.TEST_DATABASE_URL;
const devDb = dotenv.config({ path: path.join(serverDir, '.env'), processEnv: {} }).parsed?.DATABASE_URL;

if (!TEST_DB) throw new Error('Set TEST_DATABASE_URL to a separate, disposable database. It is wiped by these tests.');
if (new URL(TEST_DB).pathname.replace('/', '') === 'firstgear' || TEST_DB === devDb || TEST_DB === process.env.DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL points at the development database. Use a separate database: it is wiped by these tests.');
}

const SECRET = crypto.randomBytes(32).toString('base64url');
const WEBHOOK_KEY = crypto.randomBytes(24).toString('base64url');
// TRUST_PROXY=loopback: requests from this test may say which network they
// come from (X-Forwarded-For), to test the per-network limits.
Object.assign(process.env, { DATABASE_URL: TEST_DB, TOKEN_SECRET: SECRET, DISABLE_JOBS: '1', TRUST_PROXY: 'loopback' });
delete process.env.WEBHOOK_KEY;
const from = (ip) => ({ 'X-Forwarded-For': ip });

let server;
let base;
let db;
let closePool;
const tokens = {};
const ids = {};

async function call(method, urlPath, { token, body, raw, headers = {} } = {}) {
  const res = await fetch(base + urlPath, {
    method,
    headers: {
      ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON (static files)
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function login(identifier, password) {
  const r = await call('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(r.status, 200, `login ${identifier}: ${r.text}`);
  return r.json.token;
}

// Signs a token the way the server does, with any secret.
function forge(payload, secret, ttl = 3600) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttl })).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
}

const one = async (sql, params) => (await db.query(sql, params)).rows[0];

before(async () => {
  const reset = spawnSync(process.execPath, ['db/migrate.js', '--reset'], {
    cwd: serverDir,
    env: { ...process.env, DATABASE_URL: TEST_DB },
    encoding: 'utf8',
  });
  assert.equal(reset.status, 0, `db reset failed:\n${reset.stdout}\n${reset.stderr}`);

  db = new pg.Pool({ connectionString: TEST_DB, max: 2 });
  const { createApp } = await import(pathToFileURL(path.join(serverDir, 'src', 'app.js')).href);
  ({ pool: { end: closePool } } = { pool: await import(pathToFileURL(path.join(serverDir, 'src', 'db.js')).href).then((m) => ({ end: () => m.pool.end() })) });
  const { app } = await createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;

  for (const [name, password] of [['owner', 'owner123'], ['staff', 'staff123'], ['sunita', 'instructor123'], ['rahul', 'instructor123'], ['aarav', 'learner123'], ['meera', 'learner123']]) {
    tokens[name] = await login(name, password);
  }
  ids.aarav = Number((await one(`SELECT learner_id FROM app_user WHERE username = 'aarav'`)).learner_id);
  ids.meera = Number((await one(`SELECT learner_id FROM app_user WHERE username = 'meera'`)).learner_id);
  ids.sunita = Number((await one(`SELECT instructor_id FROM app_user WHERE username = 'sunita'`)).instructor_id);
  ids.rahul = Number((await one(`SELECT instructor_id FROM app_user WHERE username = 'rahul'`)).instructor_id);
  ids.meeraLesson = Number((await one('SELECT id FROM lesson WHERE learner_id = $1 ORDER BY starts_at LIMIT 1', [ids.meera])).id);
  ids.sunitaLesson = Number((await one(`SELECT id FROM lesson WHERE instructor_id = $1 AND starts_at < now() ORDER BY starts_at DESC LIMIT 1`, [ids.sunita])).id);
  ids.rahulLesson = Number((await one('SELECT id FROM lesson WHERE instructor_id = $1 ORDER BY starts_at LIMIT 1', [ids.rahul])).id);
  ids.meeraInvoice = Number((await one('SELECT id FROM invoice WHERE learner_id = $1 LIMIT 1', [ids.meera])).id);
  ids.vehicle = Number((await one(`SELECT id FROM vehicle WHERE kind = 'CAR' AND active ORDER BY id DESC LIMIT 1`)).id);
  const unactivated = (await db.query(
    `SELECT ln.id, p.phone, p.dob FROM learner ln JOIN person p ON p.id = ln.person_id
     WHERE p.dob IS NOT NULL AND NOT EXISTS (SELECT 1 FROM app_user u WHERE u.learner_id = ln.id)
     ORDER BY ln.id LIMIT 2`
  )).rows;
  assert.equal(unactivated.length, 2, 'demo data needs two learners without a portal account');
  [ids.newLearner, ids.otherLearner] = unactivated;
});

after(async () => {
  await new Promise((r) => server?.close(r));
  await db?.end();
  await closePool?.();
});

// ---------------------------------------------------------------- the signing secret

describe('signing secret', () => {
  it('rejects a missing, short or published TOKEN_SECRET', async () => {
    const t = await import(pathToFileURL(path.join(serverDir, 'src', 'tokens.js')).href);
    assert.equal(typeof t.tokenSecretProblem, 'function', 'tokens.js should export tokenSecretProblem()');
    assert.ok(t.tokenSecretProblem(''));
    assert.ok(t.tokenSecretProblem('short-secret'));
    assert.ok(t.tokenSecretProblem('change-me-to-a-long-random-string'), 'the .env.example value is public');
    assert.ok(t.tokenSecretProblem('dev-only-secret-change-me'), 'the old built-in fallback is public');
    assert.equal(t.tokenSecretProblem(SECRET), null);
  });

  for (const [label, secret, shouldStart] of [
    ['refuses to start with the published example secret', 'change-me-to-a-long-random-string', false],
    ['refuses to start without a secret', '', false],
    ['starts with a strong secret', SECRET, true],
  ]) {
    it(label, async () => {
      const child = spawn(process.execPath, ['src/index.js'], {
        cwd: serverDir,
        env: { ...process.env, TOKEN_SECRET: secret, PORT: '0', DATABASE_URL: TEST_DB, DISABLE_JOBS: '1' },
      });
      let out = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (out += d));
      const result = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ running: true }), 6000);
        child.once('exit', (code) => {
          clearTimeout(timer);
          resolve({ running: false, code });
        });
        child.stdout.on('data', () => {
          if (/FirstGear API on/.test(out)) {
            clearTimeout(timer);
            resolve({ running: true });
          }
        });
      });
      child.kill();
      if (shouldStart) {
        assert.ok(result.running, `server should start:\n${out}`);
      } else {
        assert.equal(result.running, false, `server should refuse to start:\n${out}`);
        assert.notEqual(result.code, 0);
        assert.match(out, /TOKEN_SECRET/);
      }
    });
  }

  it('does not accept a token signed with the published example secret', async () => {
    const forged = forge({ s: 'auth', uid: 1, role: 'OWNER' }, 'change-me-to-a-long-random-string');
    assert.equal((await call('GET', '/api/auth/me', { token: forged })).status, 401);
  });
});

// ---------------------------------------------------------------- sessions

describe('sign-in tokens and sessions', () => {
  it('rejects a token whose payload was changed', async () => {
    const [body, sig] = tokens.aarav.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    const changed = Buffer.from(JSON.stringify({ ...payload, uid: 1 })).toString('base64url');
    assert.equal((await call('GET', '/api/auth/me', { token: `${changed}.${sig}` })).status, 401);
  });

  it('rejects an expired token', async () => {
    const [body] = tokens.aarav.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    const expired = forge({ ...payload }, SECRET, -60);
    assert.equal((await call('GET', '/api/auth/me', { token: expired })).status, 401);
  });

  it('does not accept a parent share link as a sign-in token', async () => {
    const link = await call('POST', `/api/learners/${ids.aarav}/parent-link`, { token: tokens.aarav });
    assert.equal(link.status, 200, link.text);
    const shareToken = link.json.path.split('/').pop();
    assert.equal((await call('GET', `/api/public/progress/${shareToken}`)).status, 200);
    assert.equal((await call('GET', '/api/auth/me', { token: shareToken })).status, 401);
  });

  it('does not accept a sign-in token as a dashboard share link', async () => {
    assert.equal((await call('GET', `/api/public/dashboard/${tokens.owner}`)).status, 401);
    const share = await call('POST', '/api/dashboard/share', { token: tokens.owner, body: { period: 'week' } });
    assert.equal(share.status, 200);
    assert.equal((await call('GET', `/api/public${share.json.path.replace('/share/', '/dashboard/')}`)).status, 200);
  });

  it('signing out ends that session only', async () => {
    const first = await login('meera', 'learner123');
    const second = await login('meera', 'learner123');
    assert.equal((await call('POST', '/api/auth/logout', { token: first, body: {} })).status, 200);
    assert.equal((await call('GET', '/api/auth/me', { token: first })).status, 401, 'token still works after sign-out');
    assert.equal((await call('GET', '/api/auth/me', { token: second })).status, 200);
  });

  it('changing the password ends the other sessions and keeps this one', async () => {
    const created = await call('POST', '/api/rbac/users', {
      token: tokens.owner,
      body: { username: 'sectest.pw', fullName: 'Security Test', password: 'First#Pass1', role: 'STAFF' },
    });
    assert.equal(created.status, 201, created.text);
    ids.pwUser = created.json.id;
    const desk = await login('sectest.pw', 'First#Pass1');
    const phone = await login('sectest.pw', 'First#Pass1');
    const changed = await call('POST', '/api/auth/change-password', { token: desk, body: { currentPassword: 'First#Pass1', newPassword: 'Second#Pass2' } });
    assert.equal(changed.status, 200, changed.text);
    assert.equal((await call('GET', '/api/auth/me', { token: phone })).status, 401, 'other session survived a password change');
    assert.ok(changed.json.token, 'the response should carry a fresh token for this session');
    assert.equal((await call('GET', '/api/auth/me', { token: changed.json.token })).status, 200);
    tokens.pwUser = changed.json.token;
  });

  it("a password reset by the owner ends the user's sessions", async () => {
    const reset = await call('PATCH', `/api/rbac/users/${ids.pwUser}`, { token: tokens.owner, body: { password: 'Third#Pass3' } });
    assert.equal(reset.status, 200, reset.text);
    assert.equal((await call('GET', '/api/auth/me', { token: tokens.pwUser })).status, 401);
    assert.ok(await login('sectest.pw', 'Third#Pass3'));
  });
});

// ---------------------------------------------------------------- authorization

describe('learners only see their own data', () => {
  it("cannot open another learner's rating sheet", async () => {
    const r = await call('GET', `/api/lessons/${ids.meeraLesson}/rating-sheet`, { token: tokens.aarav });
    assert.equal(r.status, 403, `got ${r.status}: rating sheet exposes another learner's progress`);
  });

  it("cannot list an instructor's lessons (other learners' names)", async () => {
    const r = await call('GET', `/api/progress/instructor-day?instructorId=${ids.rahul}`, { token: tokens.aarav });
    assert.equal(r.status, 403, `got ${r.status}`);
  });

  for (const [what, method, url, body] of [
    ['progress', 'GET', () => `/api/learners/${ids.meera}/progress`],
    ['lessons', 'GET', () => `/api/learners/${ids.meera}/lessons`],
    ['profile', 'GET', () => `/api/learners/${ids.meera}/profile`],
    ['account', 'GET', () => `/api/learners/${ids.meera}/account`],
    ['invoice', 'GET', () => `/api/invoices/${ids.meeraInvoice}`],
    ['parent link', 'POST', () => `/api/learners/${ids.meera}/parent-link`, {}],
    ['booking', 'POST', () => '/api/lessons', () => ({ learnerId: ids.meera, startsAt: new Date(Date.now() + 3 * 86_400_000).toISOString() })],
    ['cancellation', 'POST', () => `/api/lessons/${ids.meeraLesson}/cancel`, {}],
    ['practice test', 'POST', () => '/api/mock-tests', () => ({ learnerId: ids.meera })],
  ]) {
    it(`cannot reach another learner's ${what}`, async () => {
      const r = await call(method, url(), { token: tokens.aarav, body: typeof body === 'function' ? body() : body });
      assert.equal(r.status, 403, `got ${r.status}: ${r.text.slice(0, 120)}`);
    });
  }

  for (const url of ['/api/enquiries', '/api/dues', '/api/rbac/users', '/api/dashboard', '/api/messages', '/api/fines', '/api/timetable', '/api/learners/search?q=a']) {
    it(`gets 403 from staff page ${url}`, async () => {
      assert.equal((await call('GET', url, { token: tokens.aarav })).status, 403);
    });
  }

  it('still sees their own progress, lessons and invoices', async () => {
    for (const url of [`/api/learners/${ids.aarav}/progress`, `/api/learners/${ids.aarav}/lessons`, `/api/learners/${ids.aarav}/account`]) {
      assert.equal((await call('GET', url, { token: tokens.aarav })).status, 200, url);
    }
  });
});

describe('instructors only act on their own lessons', () => {
  it("cannot list or rate another instructor's lessons", async () => {
    assert.equal((await call('GET', `/api/progress/instructor-day?instructorId=${ids.rahul}`, { token: tokens.sunita })).status, 403);
    assert.equal((await call('GET', `/api/lessons/${ids.rahulLesson}/rating-sheet`, { token: tokens.sunita })).status, 403);
    const rate = await call('POST', `/api/lessons/${ids.rahulLesson}/ratings`, { token: tokens.sunita, body: { ratings: [{ skillId: 1, rating: 3 }] } });
    assert.equal(rate.status, 403);
  });

  it('can open their own day and rating sheets; staff can open any', async () => {
    assert.equal((await call('GET', `/api/progress/instructor-day?instructorId=${ids.sunita}`, { token: tokens.sunita })).status, 200);
    assert.equal((await call('GET', `/api/lessons/${ids.sunitaLesson}/rating-sheet`, { token: tokens.sunita })).status, 200);
    assert.equal((await call('GET', `/api/progress/instructor-day?instructorId=${ids.rahul}`, { token: tokens.staff })).status, 200);
    assert.equal((await call('GET', `/api/lessons/${ids.rahulLesson}/rating-sheet`, { token: tokens.staff })).status, 200);
  });

  it("cannot return another instructor's trip", async () => {
    const trip = await call('POST', `/api/fleet/vehicles/${ids.vehicle}/trips`, { token: tokens.staff, body: { instructorId: ids.rahul, purpose: 'FUEL' } });
    assert.equal(trip.status, 201, trip.text);
    assert.equal((await call('POST', `/api/fleet/trips/${trip.json.id}/return`, { token: tokens.sunita, body: {} })).status, 403);
    assert.equal((await call('POST', `/api/fleet/trips/${trip.json.id}/return`, { token: tokens.rahul, body: {} })).status, 200);
  });

  it('an instructor login without a linked profile gets no lesson access', async () => {
    await db.query(`UPDATE app_user SET instructor_id = NULL WHERE username = 'sunita'`);
    try {
      const day = await call('GET', `/api/progress/instructor-day?instructorId=${ids.rahul}`, { token: tokens.sunita });
      assert.equal(day.status, 403, `unlinked instructor read another instructor's day (${day.status})`);
      const sheet = await call('GET', `/api/lessons/${ids.rahulLesson}/rating-sheet`, { token: tokens.sunita });
      assert.equal(sheet.status, 403, `unlinked instructor opened a rating sheet (${sheet.status})`);
      const check = await call('POST', `/api/fleet/vehicles/${ids.vehicle}/daily-check`, {
        token: tokens.sunita,
        body: { instructorId: ids.rahul, startsOk: true, dualBrakeOk: true, lightsOk: true, tyresOk: true },
      });
      assert.equal(check.status, 403, `unlinked instructor logged a check as someone else (${check.status})`);
    } finally {
      await db.query(`UPDATE app_user SET instructor_id = $1 WHERE username = 'sunita'`, [ids.sunita]);
    }
  });
});

describe('signed-out visitors', () => {
  for (const url of ['/api/auth/me', '/api/learners/1/progress', '/api/dashboard', '/api/rbac/users', '/api/messages']) {
    it(`get 401 from ${url}`, async () => {
      assert.equal((await call('GET', url)).status, 401);
    });
  }
});

// ---------------------------------------------------------------- webhooks

describe('httpSMS webhooks', () => {
  const missedCall = { type: 'message.call.missed', data: { contact: '+919876543210' } };

  it('are switched off while WEBHOOK_KEY is not set', async () => {
    delete process.env.WEBHOOK_KEY;
    const r = await call('POST', '/api/webhooks/httpsms/missed-call', { body: missedCall });
    assert.equal(r.status, 503, `anyone can create enquiries and queue SMS (${r.status})`);
    assert.equal((await call('POST', '/api/webhooks/httpsms/sms', { body: { type: 'x', data: { content: 'hello' } } })).status, 503);
  });

  it('need the right key once WEBHOOK_KEY is set', async () => {
    process.env.WEBHOOK_KEY = WEBHOOK_KEY;
    try {
      assert.equal((await call('POST', '/api/webhooks/httpsms/missed-call', { body: missedCall })).status, 401);
      assert.equal((await call('POST', '/api/webhooks/httpsms/missed-call?key=wrong', { body: missedCall })).status, 401);
      const ok = await call('POST', `/api/webhooks/httpsms/missed-call?key=${WEBHOOK_KEY}`, { body: missedCall });
      assert.equal(ok.status, 201, ok.text);
      const viaHeader = await call('POST', '/api/webhooks/httpsms/sms', { headers: { 'X-Webhook-Key': WEBHOOK_KEY }, body: { type: 'x', data: { content: 'hello' } } });
      assert.equal(viaHeader.status, 200, viaHeader.text);
    } finally {
      delete process.env.WEBHOOK_KEY;
    }
  });
});

// ---------------------------------------------------------------- headers

describe('HTTP headers', () => {
  it('API responses are not cached, sniffed or framed', async () => {
    const r = await call('GET', '/api/health');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('x-powered-by'), null);
  });

  it('the web app is served with a Content-Security-Policy', { skip: !fs.existsSync(path.join(serverDir, '..', 'web', 'dist', 'index.html')) && 'web/dist not built' }, async () => {
    const r = await call('GET', '/');
    const csp = r.headers.get('content-security-policy') ?? '';
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
  });
});

// ---------------------------------------------------------------- input limits

describe('input handling', () => {
  it('rejects oversized request bodies', async () => {
    const r = await call('POST', '/api/auth/login', { raw: JSON.stringify({ identifier: 'x'.repeat(200_000), password: 'y' }) });
    assert.equal(r.status, 413);
  });

  it('still accepts a signed enrolment form of several hundred KB', async () => {
    const r = await call('POST', '/api/enrolments', { token: tokens.staff, raw: JSON.stringify({ signaturePng: `data:image/png;base64,${'A'.repeat(450_000)}` }) });
    assert.equal(r.status, 400, `expected a validation error, got ${r.status}`);
  });

  it('answers a huge array with one short error, not one error per element', async () => {
    // 20,000 items still fit under the body limit; the schema allows 25.
    const r = await call('POST', `/api/lessons/${ids.sunitaLesson}/ratings`, { token: tokens.sunita, raw: JSON.stringify({ ratings: new Array(20_000).fill(0) }) });
    assert.equal(r.status, 400);
    assert.ok(r.text.length < 2_000, `error response is ${r.text.length} bytes`);
  });

  it('treats SQL in search boxes as text', async () => {
    for (const q of ["' OR '1'='1", "'; DROP TABLE learner; --", '%_%']) {
      const r = await call('GET', `/api/learners/search?q=${encodeURIComponent(q)}`, { token: tokens.staff });
      assert.equal(r.status, 200, r.text);
      assert.ok(Array.isArray(r.json));
    }
    assert.ok(await one('SELECT count(*) FROM learner'));
  });

  it('rejects malformed JSON', async () => {
    assert.equal((await call('POST', '/api/auth/login', { raw: '{"identifier":' })).status, 400);
  });

  it('does not serve files outside the web build', async () => {
    for (const url of ['/assets/..%2f..%2f..%2fserver%2f.env', '/..%2fserver%2f.env', '/%2e%2e/%2e%2e/server/.env', '/assets/../../server/src/db.js']) {
      const r = await call('GET', url);
      assert.ok(!/DATABASE_URL|TOKEN_SECRET|setTypeParser/.test(r.text), `${url} leaked a server file`);
    }
  });
});

// ---------------------------------------------------------------- normal use still works

describe('normal use still works', () => {
  it('an instructor rates their own lesson', async () => {
    const lesson = await one(
      `SELECT l.id, v.kind FROM lesson l JOIN vehicle v ON v.id = l.vehicle_id
       WHERE l.instructor_id = $1 AND l.status = 'DONE' ORDER BY l.starts_at DESC LIMIT 1`,
      [ids.rahul]
    );
    const skill = await one('SELECT id FROM skill WHERE vehicle_kind = $1 ORDER BY sort_order LIMIT 1', [lesson.kind]);
    const r = await call('POST', `/api/lessons/${lesson.id}/ratings`, { token: tokens.rahul, body: { ratings: [{ skillId: Number(skill.id), rating: 3 }], note: 'Good clutch control.' } });
    assert.equal(r.status, 200, r.text);
    const empty = await call('POST', `/api/lessons/${lesson.id}/ratings`, { token: tokens.rahul, body: { ratings: [] } });
    assert.equal(empty.status, 400);
    assert.deepEqual(empty.json.fields?.ratings, ['Rate at least one skill']);
  });

  it('a learner takes and hands in a practice test', async () => {
    const start = await call('POST', '/api/mock-tests', { token: tokens.aarav, body: { learnerId: ids.aarav } });
    assert.equal(start.status, 201, start.text);
    const answers = start.json.questions.map((q) => ({ questionId: q.id, chosenIdx: 0 }));
    const submit = await call('POST', `/api/mock-tests/${start.json.attemptId}/submit`, { token: tokens.aarav, body: { answers } });
    assert.equal(submit.status, 200, submit.text);
    assert.equal(submit.json.review.length, start.json.questions.length);
  });

  it('the owner saves role permissions', async () => {
    const roles = await call('GET', '/api/rbac/roles', { token: tokens.owner });
    const permissions = roles.json.rolePermissions.LEARNER;
    const r = await call('PUT', '/api/rbac/roles/LEARNER/permissions', { token: tokens.owner, body: { permissions } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([...r.json.permissions].sort(), [...permissions].sort());
  });

  it('staff record a failed driving test with what went wrong', async () => {
    // No such test: the request gets past validation and stops at the lookup.
    const r = await call('POST', '/api/licence/tests/999999/result', { token: tokens.staff, body: { result: 'FAIL', failedItems: ['Gradient: rolled back'] } });
    assert.equal(r.json.fields, undefined, `the list of failed items should pass validation: ${r.text}`);
    assert.match(r.json.error, /not found/i);
  });
});

// ---------------------------------------------------------------- brute force (last: it locks accounts)

describe('brute-force protection', () => {
  it('activating a learner account works with the right phone and date of birth', async () => {
    const r = await call('POST', '/api/auth/activate-learner', {
      body: { phone: ids.newLearner.phone, dob: ids.newLearner.dob, username: 'sectest.learner', password: 'Learner#Pass1' },
    });
    assert.equal(r.status, 201, r.text);
  });

  it('locks sign-in for an account after repeated wrong passwords', async () => {
    const statuses = [];
    for (let i = 0; i < 12; i++) {
      statuses.push((await call('POST', '/api/auth/login', { headers: from('198.51.100.7'), body: { identifier: 'staff', password: `wrong-${i}` } })).status);
    }
    assert.ok(statuses.includes(429), `no lockout after 12 wrong passwords: ${statuses.join(',')}`);
    const right = await call('POST', '/api/auth/login', { headers: from('198.51.100.7'), body: { identifier: 'staff', password: 'staff123' } });
    assert.equal(right.status, 429, 'the right password still works during the lockout: guessing can continue');
    assert.ok(Number(right.headers.get('retry-after')) > 0);
  });

  it("someone guessing a password does not lock the owner out on their own network", async () => {
    const elsewhere = await call('POST', '/api/auth/login', { headers: from('192.0.2.44'), body: { identifier: 'staff', password: 'staff123' } });
    assert.equal(elsewhere.status, 200, `the real user is locked out by the attacker's failures (${elsewhere.status})`);
  });

  it('one network cannot try many accounts, but users who signed in from it before still can', async () => {
    const office = from('203.0.113.50');
    assert.equal((await call('POST', '/api/auth/login', { headers: office, body: { identifier: 'owner', password: 'owner123' } })).status, 200);
    const statuses = [];
    for (let i = 0; i < 52; i++) {
      statuses.push((await call('POST', '/api/auth/login', { headers: office, body: { identifier: `nobody${i}`, password: 'guess' } })).status);
    }
    assert.ok(statuses.includes(429), `no network limit after 52 failures: ${[...new Set(statuses)].join(',')}`);
    assert.equal((await call('POST', '/api/auth/login', { headers: office, body: { identifier: 'meera', password: 'learner123' } })).status, 429);
    assert.equal((await call('POST', '/api/auth/login', { headers: office, body: { identifier: 'owner', password: 'owner123' } })).status, 200, 'the owner was locked out of their own office');
  });

  it('limits date-of-birth guessing when activating an account', async () => {
    const statuses = [];
    for (let i = 0; i < 8; i++) {
      const dob = `19${80 + i}-01-01`;
      statuses.push((await call('POST', '/api/auth/activate-learner', {
        headers: from('198.51.100.7'),
        body: { phone: ids.otherLearner.phone, dob, username: `sectest.guess${i}`, password: 'Guess#Pass1' },
      })).status);
    }
    assert.ok(statuses.includes(429), `no limit after 8 wrong dates of birth: ${statuses.join(',')}`);
  });

  it('the learner can still activate their account from their own network', async () => {
    const r = await call('POST', '/api/auth/activate-learner', {
      headers: from('192.0.2.45'),
      body: { phone: ids.otherLearner.phone, dob: ids.otherLearner.dob, username: 'sectest.real', password: 'Learner#Pass2' },
    });
    assert.equal(r.status, 201, `the learner is locked out by someone else's guesses (${r.status}): ${r.text}`);
  });

  it('limits guessing the current password', async () => {
    const statuses = [];
    for (let i = 0; i < 8; i++) {
      statuses.push((await call('POST', '/api/auth/change-password', { token: tokens.rahul, body: { currentPassword: `wrong-${i}`, newPassword: 'Whatever#Pass1' } })).status);
    }
    assert.ok(statuses.includes(429), `no limit after 8 wrong current passwords: ${statuses.join(',')}`);
  });

  it('counts an IPv6 visitor by network, so hopping addresses does not reset the limit', async () => {
    const statuses = [];
    for (let i = 0; i < 12; i++) {
      statuses.push((await call('POST', '/api/auth/login', { headers: from(`2001:db8:5:6::${(i + 1).toString(16)}`), body: { identifier: 'rahul', password: `wrong-${i}` } })).status);
    }
    assert.ok(statuses.includes(429), `new IPv6 address in the same /64 got fresh tries: ${statuses.join(',')}`);
  });
});

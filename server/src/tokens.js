import crypto from 'node:crypto';

// Signed, expiring tokens for sign-in sessions and read-only share links
// (parent progress view, owner dashboard). Format: base64url(payload).base64url(HMAC-SHA256).
// Nobody can change the user, learner id or expiry without breaking the
// signature, as long as TOKEN_SECRET stays secret: whoever knows it can sign
// in as anyone, including the owner.
const MIN_SECRET_LENGTH = 32;
// Values published in this repository (the old built-in fallback and the .env.example placeholder).
const PUBLIC_SECRETS = new Set(['dev-only-secret-change-me', 'change-me-to-a-long-random-string']);
export const SECRET_HELP = `Generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`;

// Why `value` cannot be used as TOKEN_SECRET, or null when it can.
export function tokenSecretProblem(value = process.env.TOKEN_SECRET) {
  if (!value) return 'TOKEN_SECRET is not set.';
  if (PUBLIC_SECRETS.has(value)) return 'TOKEN_SECRET is still the example value published with the code.';
  if (value.length < MIN_SECRET_LENGTH) return `TOKEN_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`;
  return null;
}

function secret() {
  const problem = tokenSecretProblem();
  if (problem) throw new Error(`${problem} ${SECRET_HELP}`);
  return process.env.TOKEN_SECRET;
}

export function signToken(payload, ttlSeconds) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token) {
  const [body, sig] = String(token ?? '').split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.exp > Date.now() / 1000 ? payload : null;
  } catch {
    return null;
  }
}

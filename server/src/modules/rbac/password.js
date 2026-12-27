import crypto from 'node:crypto';
import { promisify } from 'node:util';

// The async scrypt runs on libuv's thread pool, so a burst of sign-ins does
// not freeze every other request the way scryptSync does.
const scrypt = promisify(crypto.scrypt);
const KEY_LEN = 64;

/** Hash a plaintext password using scrypt with a random 16-byte salt. */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, KEY_LEN);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

/** Verify a plaintext password against a stored `scrypt$salt$hash` string. */
export async function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const [scheme, salt, hashHex] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  // A damaged hash decodes short (or empty); comparing a 0-byte key would accept any password.
  if (expected.length !== KEY_LEN) return false;
  const actual = await scrypt(password, salt, KEY_LEN);
  return crypto.timingSafeEqual(actual, expected);
}

// Checked when no account matches, so an unknown username takes as long as a
// wrong password and response times do not reveal which accounts exist.
let unknownAccountHash = null;
export function hashForUnknownAccount() {
  unknownAccountHash ??= hashPassword(crypto.randomBytes(16).toString('hex'));
  return unknownAccountHash;
}

import crypto from 'node:crypto';
import { HttpError } from './errors.js';

// The httpSMS phone calls our webhooks with ?key=WEBHOOK_KEY (or an
// X-Webhook-Key header). Without a key set on the server the webhooks are
// switched off: otherwise anyone could create enquiries, and the SMS each one
// sends, or traffic fines charged to whoever was driving.
const MIN_KEY_LENGTH = 16;
const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

export function requireWebhookKey(req, _res, next) {
  const expected = process.env.WEBHOOK_KEY ?? '';
  if (expected.length < MIN_KEY_LENGTH) {
    throw new HttpError(503, `Webhooks are switched off. Set WEBHOOK_KEY (at least ${MIN_KEY_LENGTH} characters) on the server to turn them on.`);
  }
  const given = req.get('x-webhook-key') ?? req.query.key ?? '';
  // Equal-length digests, so the comparison takes the same time for any key.
  if (!crypto.timingSafeEqual(digest(given), digest(expected))) throw new HttpError(401, 'Bad webhook key');
  next();
}

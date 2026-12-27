import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message, details) => new HttpError(400, message, details);
export const unauthorized = (message = 'Please sign in to continue.') => new HttpError(401, message);
export const forbidden = (message = 'You do not have permission to perform this action.') => new HttpError(403, message);
export const notFound = (what) => new HttpError(404, `${what} not found`);
export const conflict = (message, details) => new HttpError(409, message, details);
export function tooManyRequests(message, retryAfterSeconds) {
  const err = new HttpError(429, message);
  err.retryAfter = retryAfterSeconds;
  return err;
}

// Friendly text for named database constraints. Each module registers its own
// messages, so nobody has to edit this shared file.
const constraintMessages = {};
export function registerConstraintMessages(messages) {
  Object.assign(constraintMessages, messages);
}

// Central error handler: turns validation and database errors into clear
// JSON responses instead of 500s.
export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Please check the highlighted fields.', fields: err.flatten().fieldErrors });
  }
  if (err instanceof HttpError) {
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'The request is too large.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON.' });
  }
  const friendly = err.constraint && constraintMessages[err.constraint];
  // PostgreSQL error codes: https://www.postgresql.org/docs/current/errcodes-appendix.html
  switch (err.code) {
    case '23P01': // exclusion_violation: two reservations overlap
      return res.status(409).json({ error: friendly ?? 'That time overlaps an existing booking.' });
    case '23505': // unique_violation
      return res.status(409).json({ error: friendly ?? 'This record already exists.' });
    case '23514': // check_violation: CHECK constraints and our trigger guards
      return res.status(400).json({ error: friendly ?? err.message });
    case '23503': // foreign_key_violation
      return res.status(400).json({ error: friendly ?? 'A linked record does not exist.' });
    case '22P02':
    case '22007':
    case '22008':
      return res.status(400).json({ error: 'Invalid value in the request.' });
    default:
      console.error(err);
      return res.status(500).json({ error: 'Something went wrong on the server.' });
  }
}

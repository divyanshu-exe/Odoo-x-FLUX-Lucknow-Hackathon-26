// Shared zod building blocks so every module validates the same way.
import { z } from 'zod';

export { z };

export const id = z.coerce.number().int().positive();
export const paise = z.coerce.number().int().positive().max(100_000_000);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');
export const isoDateTime = z.string().datetime({ offset: true, message: 'Use an ISO date-time, e.g. 2026-12-27T07:00:00+05:30' });
export const personName = z.string().trim().min(2, 'At least 2 characters').max(80, 'At most 80 characters');

// Accepts "98220 12345", "+91 9822012345", "09822012345" and stores "9822012345".
export const phone = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, ''))
  .refine((s) => /^[6-9]\d{9}$/.test(s), 'Enter a valid 10-digit Indian mobile number');

export const newPassword = z.string().min(8, 'At least 8 characters').max(120, 'At most 120 characters');

// zod 3 keeps checking every element of an array after .max() has already
// failed, collecting one error per element: a big array of junk costs a lot of
// memory and a huge reply. This checks the length first and only then the items.
export const boundedArray = (item, max, { min = 0, minMessage } = {}) =>
  z.array(z.unknown()).min(min, minMessage).max(max, `At most ${max} items`).pipe(z.array(item));

// Query-string booleans arrive as text: "true"/"1" -> true.
export const queryBool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

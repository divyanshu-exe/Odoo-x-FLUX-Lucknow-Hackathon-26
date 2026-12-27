import { query } from '../../db.js';
import { queryPaginated } from '../../pagination.js';

export async function listMessages({ status = null, lang = null, q = null, page, pageSize } = {}) {
  const search = q?.trim() || null;
  return queryPaginated({
    selectSql: 'SELECT *',
    fromWhereSql: `FROM message_outbox
                   WHERE ($1::text IS NULL OR status = $1)
                     AND ($2::text IS NULL OR lang = $2)
                     AND ($3::text IS NULL OR to_phone LIKE '%' || $3 || '%' OR template ILIKE '%' || $3 || '%' OR body ILIKE '%' || $3 || '%')`,
    orderSql: 'ORDER BY created_at DESC',
    params: [status, lang, search],
    page,
    pageSize: pageSize ?? 20,
  });
}

export async function markSent(messageId) {
  const { rows } = await query(
    `UPDATE message_outbox SET status = 'SENT', sent_at = now() WHERE id = $1 AND status <> 'SENT' RETURNING *`,
    [messageId]
  );
  return rows[0] ?? null;
}

export const gatewayConfigured = () => Boolean(process.env.HTTPSMS_API_KEY && process.env.HTTPSMS_FROM);

// Worker: sends queued messages through an Android phone running httpSMS
// (https://httpsms.com, open source). Without HTTPSMS_API_KEY the messages stay
// queued and staff send them with one click via WhatsApp (wa.me links).
export async function sendQueued() {
  if (!gatewayConfigured()) return 0;
  const apiKey = process.env.HTTPSMS_API_KEY;
  const from = process.env.HTTPSMS_FROM;
  const { rows } = await query(
    `SELECT * FROM message_outbox WHERE status = 'QUEUED' AND send_after <= now() ORDER BY send_after LIMIT 20`
  );
  let sent = 0;
  for (const m of rows) {
    try {
      const res = await fetch('https://api.httpsms.com/v1/messages/send', {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: `+91${m.to_phone}`, content: m.body }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`httpSMS ${res.status}`);
      await query(`UPDATE message_outbox SET status = 'SENT', sent_at = now(), attempts = attempts + 1 WHERE id = $1`, [m.id]);
      sent++;
    } catch {
      await query(
        `UPDATE message_outbox SET attempts = attempts + 1,
           status = CASE WHEN attempts + 1 >= 5 THEN 'FAILED' ELSE 'QUEUED' END,
           send_after = now() + INTERVAL '2 minutes'
         WHERE id = $1`,
        [m.id]
      );
    }
  }
  return sent;
}

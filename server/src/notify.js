// Outbox pattern: every SMS/WhatsApp message is first stored in message_outbox
// (inside the same transaction as the booking that caused it). A worker sends
// it later, so a slow or offline SMS gateway never blocks a booking and no
// message is lost.
export async function queueMessage(db, { phone, lang = 'en', template, body, sendAfter = null }) {
  if (!phone) return;
  await db.query(
    `INSERT INTO message_outbox (to_phone, lang, template, body, send_after)
     VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()))`,
    [phone, lang, template, body.slice(0, 640), sendAfter]
  );
}

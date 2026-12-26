// Outbox pattern: every SMS/WhatsApp message is first stored in message_outbox
// (inside the same transaction as the booking that caused it). A worker sends
// it later, so a slow or offline SMS gateway never blocks a booking and no
// message is lost.
//
// messages: [{ phone, lang?, template, body, sendAfter? }]. All rows go in with
// one INSERT, so a job that queues 50 reminders makes 1 round trip, not 50.
export async function queueMessages(db, messages) {
  const list = messages.filter((m) => m.phone);
  if (!list.length) return;
  await db.query(
    `INSERT INTO message_outbox (to_phone, lang, template, body, send_after)
     SELECT m.phone, m.lang, m.template, m.body, COALESCE(m.send_after, now())
     FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::timestamptz[]) AS m (phone, lang, template, body, send_after)`,
    [
      list.map((m) => m.phone),
      list.map((m) => m.lang ?? 'en'),
      list.map((m) => m.template),
      list.map((m) => m.body.slice(0, 640)),
      list.map((m) => m.sendAfter ?? null),
    ]
  );
}

export function queueMessage(db, message) {
  return queueMessages(db, [message]);
}

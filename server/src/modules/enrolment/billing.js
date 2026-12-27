import { query, withTransaction } from '../../db.js';
import { badRequest, notFound } from '../../errors.js';
import { queueMessage } from '../../notify.js';
import { queryPaginated } from '../../pagination.js';
import { getSchool, getSetting } from '../../settings.js';
import { fmtDateTime } from '../../time.js';
import { SAC, financialYear, splitGst } from './gst.js';

const inr = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rupees = (paise) => `₹${inr.format(paise / 100)}`;

// GST invoice numbers must be consecutive and unique within a financial year.
// The upsert locks the counter row, so concurrent invoices queue up, and a
// rolled-back transaction also rolls back its number: no gaps, no duplicates.
async function nextInvoiceNumber(db, issuedAt) {
  const fy = financialYear(issuedAt);
  const { rows } = await db.query(
    `INSERT INTO invoice_counter (fy, last_no) VALUES ($1, 1)
     ON CONFLICT (fy) DO UPDATE SET last_no = invoice_counter.last_no + 1
     RETURNING last_no`,
    [fy]
  );
  return { fy, number: `FG/${fy}/${String(rows[0].last_no).padStart(6, '0')}` }; // e.g. FG/26-27/000123
}

// lines: [{ kind, description, taxable, amountPaise, lessonId? }]
// Taxable lines get 9% CGST + 9% SGST. Government fees are not taxable: the
// school only passes them on to the RTO (pure agent), so they are shown apart.
export async function createInvoice(db, { learnerId, enrollmentId = null, lines, issuedAt = new Date() }) {
  const inclusive = (await getSetting('prices_include_gst', true)) === true;
  const priced = lines.map((l) => {
    if (!l.taxable) return { ...l, sac: null, value: l.amountPaise, cgst: 0, sgst: 0, amount: l.amountPaise };
    const g = splitGst(l.amountPaise, inclusive);
    return { ...l, sac: SAC, value: g.taxable, cgst: g.cgst, sgst: g.sgst, amount: g.total };
  });
  const sum = (list, key) => list.reduce((s, l) => s + l[key], 0);
  const taxed = priced.filter((l) => l.taxable);
  const untaxed = priced.filter((l) => !l.taxable);
  const totals = {
    taxable: sum(taxed, 'value'),
    cgst: sum(taxed, 'cgst'),
    sgst: sum(taxed, 'sgst'),
    pureAgent: sum(untaxed, 'value'),
  };
  const total = totals.taxable + totals.cgst + totals.sgst + totals.pureAgent;

  const { fy, number } = await nextInvoiceNumber(db, issuedAt);
  const { rows } = await db.query(
    `INSERT INTO invoice (number, fy, learner_id, enrollment_id, issued_at, taxable_paise, cgst_paise, sgst_paise, pure_agent_paise, total_paise)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [number, fy, learnerId, enrollmentId, issuedAt, totals.taxable, totals.cgst, totals.sgst, totals.pureAgent, total]
  );
  for (const l of priced) {
    await db.query(
      `INSERT INTO invoice_line (invoice_id, kind, description, sac, taxable, value_paise, cgst_paise, sgst_paise, amount_paise, lesson_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [rows[0].id, l.kind, l.description, l.sac, l.taxable, l.value, l.cgst, l.sgst, l.amount, l.lessonId ?? null]
    );
  }
  return rows[0];
}

// Course fee (taxable) + government licence fees (not taxable) for Car + Licence.
// Refresher courses are billed per lesson instead.
export async function createCourseInvoice(db, enrollmentId, issuedAt = new Date()) {
  const { rows } = await db.query(
    `SELECT e.id, e.learner_id, e.price_snapshot_paise, c.name, c.includes_licence_service, c.priced_per_lesson
     FROM enrollment e JOIN course c ON c.id = e.course_id WHERE e.id = $1`,
    [enrollmentId]
  );
  const e = rows[0];
  if (!e) throw notFound('Enrolment');
  if (e.priced_per_lesson) return null;

  const lines = [{ kind: 'COURSE', description: `${e.name} course`, taxable: true, amountPaise: e.price_snapshot_paise }];
  if (e.includes_licence_service) {
    const fees = await db.query('SELECT description, amount_paise FROM fee_table ORDER BY sort_order');
    for (const f of fees.rows) {
      lines.push({ kind: 'GOVT_FEE', description: `${f.description} (paid to the RTO on your behalf)`, taxable: false, amountPaise: f.amount_paise });
    }
  }
  const invoice = await createInvoice(db, { learnerId: e.learner_id, enrollmentId: e.id, lines, issuedAt });

  // Half on joining, the rest before the driving test.
  const first = Math.round(invoice.total_paise / 2);
  await db.query(
    `INSERT INTO instalment (enrollment_id, seq, due_event, amount_paise)
     VALUES ($1, 1, 'ON_JOINING', $2), ($1, 2, 'BEFORE_TEST', $3)`,
    [e.id, first, invoice.total_paise - first]
  );
  return invoice;
}

// Extra lessons and refresher lessons are billed once they count as used
// (done, cancelled late or missed). The unique index on invoice_line.lesson_id
// guarantees a lesson is never billed twice, even if this runs in parallel.
export async function billUsedLessons() {
  const { rows } = await query(
    `SELECT l.id, l.learner_id, l.enrollment_id, l.kind, l.price_paise, l.starts_at
     FROM lesson l
     WHERE l.kind IN ('EXTRA', 'REFRESHER') AND l.counts_against_course AND l.price_paise > 0
       AND NOT EXISTS (SELECT 1 FROM invoice_line il WHERE il.lesson_id = l.id)
     ORDER BY l.starts_at`
  );
  for (const l of rows) {
    const label = l.kind === 'EXTRA' ? 'Extra lesson' : 'Refresher lesson';
    await withTransaction((db) =>
      createInvoice(db, {
        learnerId: l.learner_id,
        enrollmentId: l.enrollment_id,
        lines: [{ kind: l.kind === 'EXTRA' ? 'EXTRA_LESSON' : 'REFRESHER', description: `${label}, ${fmtDateTime(l.starts_at)}`, taxable: true, amountPaise: l.price_paise, lessonId: l.id }],
      })
    );
  }
  return rows.length;
}

// Payments are split across the learner's open invoices, oldest first.
export async function recordPayment({ learnerId, amountPaise, mode, reference }, { receivedAt = null, silent = false } = {}) {
  return withTransaction(async (db) => {
    // Lock this learner's invoices so two cashiers cannot use the same balance twice.
    await db.query('SELECT id FROM invoice WHERE learner_id = $1 FOR UPDATE', [learnerId]);
    const { rows: open } = await db.query(
      `SELECT i.id, i.number, b.due_paise
       FROM invoice i JOIN invoice_balance b ON b.invoice_id = i.id
       WHERE i.learner_id = $1 AND b.due_paise > 0
       ORDER BY i.issued_at, i.id`,
      [learnerId]
    );
    const totalDue = open.reduce((s, r) => s + r.due_paise, 0);
    if (totalDue === 0) throw badRequest('Nothing is due for this learner.');
    if (amountPaise > totalDue) throw badRequest(`Only ${rupees(totalDue)} is due. Enter that amount or less.`);

    const { rows } = await db.query(
      `INSERT INTO payment (learner_id, amount_paise, mode, reference, received_at)
       VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now())) RETURNING *`,
      [learnerId, amountPaise, mode, reference || null, receivedAt]
    );
    const payment = rows[0];
    let left = amountPaise;
    const allocations = [];
    for (const inv of open) {
      if (left === 0) break;
      const part = Math.min(left, inv.due_paise);
      await db.query('INSERT INTO payment_allocation (payment_id, invoice_id, amount_paise) VALUES ($1, $2, $3)', [payment.id, inv.id, part]);
      allocations.push({ invoice: inv.number, amountPaise: part });
      left -= part;
    }
    const balance = totalDue - amountPaise;
    if (!silent) {
      const { rows: p } = await db.query('SELECT p.phone FROM learner l JOIN person p ON p.id = l.person_id WHERE l.id = $1', [learnerId]);
      await queueMessage(db, {
        phone: p[0]?.phone,
        template: 'payment_received',
        body: `FirstGear: ${rupees(amountPaise)} received by ${mode}, thank you. Balance due: ${rupees(balance)}.`,
      });
    }
    return { payment, allocations, balancePaise: balance };
  });
}

export async function getInvoice(invoiceId) {
  const { rows } = await query(
    `SELECT i.*, b.paid_paise, b.due_paise, p.full_name, p.phone, p.address
     FROM invoice i
     JOIN invoice_balance b ON b.invoice_id = i.id
     JOIN learner ln ON ln.id = i.learner_id
     JOIN person p ON p.id = ln.person_id
     WHERE i.id = $1`,
    [invoiceId]
  );
  if (!rows.length) throw notFound('Invoice');
  const invoice = rows[0];
  const [lines, payments, school] = await Promise.all([
    query('SELECT * FROM invoice_line WHERE invoice_id = $1 ORDER BY taxable DESC, id', [invoiceId]),
    query(
      `SELECT p.id, p.mode, p.reference, p.received_at, a.amount_paise
       FROM payment_allocation a JOIN payment p ON p.id = a.payment_id
       WHERE a.invoice_id = $1 ORDER BY p.received_at`,
      [invoiceId]
    ),
    getSchool(),
  ]);
  const upiLink =
    invoice.due_paise > 0
      ? `upi://pay?pa=${encodeURIComponent(school.upiId)}&pn=${encodeURIComponent(school.name)}&am=${(invoice.due_paise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(invoice.number)}`
      : null;
  return { ...invoice, lines: lines.rows, payments: payments.rows, school, upiLink };
}

export async function learnerAccount(learnerId) {
  const [invoices, payments, instalments] = await Promise.all([
    query(
      `SELECT i.id, i.number, i.issued_at, i.total_paise, b.paid_paise, b.due_paise
       FROM invoice i JOIN invoice_balance b ON b.invoice_id = i.id
       WHERE i.learner_id = $1 ORDER BY i.issued_at`,
      [learnerId]
    ),
    query('SELECT id, amount_paise, mode, reference, received_at FROM payment WHERE learner_id = $1 ORDER BY received_at', [learnerId]),
    query(
      `SELECT ins.seq, ins.due_event, ins.amount_paise
       FROM instalment ins JOIN enrollment e ON e.id = ins.enrollment_id
       WHERE e.learner_id = $1 AND e.status = 'ACTIVE' ORDER BY ins.seq`,
      [learnerId]
    ),
  ]);
  const paid = payments.rows.reduce((s, p) => s + p.amount_paise, 0);
  // An instalment is paid once the running total of payments covers it.
  let running = 0;
  const plan = instalments.rows.map((i) => {
    running += i.amount_paise;
    return { ...i, paid: paid >= running };
  });
  return {
    invoices: invoices.rows,
    payments: payments.rows,
    instalments: plan,
    totalDuePaise: invoices.rows.reduce((s, i) => s + i.due_paise, 0),
  };
}

export async function dues({ q = null, minDuePaise = 0, page, pageSize } = {}) {
  const search = q?.trim() || null;
  return queryPaginated({
    selectSql: `SELECT ln.id AS learner_id, p.full_name, p.phone, sum(b.due_paise)::int AS due_paise, min(i.issued_at) AS oldest_invoice`,
    fromWhereSql: `FROM invoice_balance b
                   JOIN invoice i ON i.id = b.invoice_id
                   JOIN learner ln ON ln.id = b.learner_id
                   JOIN person p ON p.id = ln.person_id
                   WHERE b.due_paise > 0
                     AND ($1::text IS NULL OR $1 <% p.full_name OR p.full_name ILIKE '%' || $1 || '%' OR p.phone LIKE $1 || '%')
                   GROUP BY ln.id, p.full_name, p.phone
                   HAVING sum(b.due_paise) >= $2`,
    orderSql: 'ORDER BY due_paise DESC, p.full_name, ln.id',
    countSql: `SELECT count(*)::int AS c FROM (
                 SELECT ln.id
                 FROM invoice_balance b
                 JOIN invoice i ON i.id = b.invoice_id
                 JOIN learner ln ON ln.id = b.learner_id
                 JOIN person p ON p.id = ln.person_id
                 WHERE b.due_paise > 0
                   AND ($1::text IS NULL OR $1 <% p.full_name OR p.full_name ILIKE '%' || $1 || '%' OR p.phone LIKE $1 || '%')
                 GROUP BY ln.id
                 HAVING sum(b.due_paise) >= $2
               ) _dues`,
    params: [search, minDuePaise],
    page,
    pageSize: pageSize ?? 15,
  });
}

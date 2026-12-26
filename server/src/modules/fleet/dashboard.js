import { query } from '../../db.js';
import { getSetting } from '../../settings.js';
import { addDays, istDateTime, todayIST } from '../../time.js';

export function periodRange(period) {
  const today = todayIST();
  const to = istDateTime(addDays(today, 1), '00:00');
  if (period === 'today') return { from: istDateTime(today, '00:00'), to, label: 'Today' };
  if (period === 'week') return { from: istDateTime(addDays(today, -6), '00:00'), to, label: 'Last 7 days' };
  return { from: istDateTime(`${today.slice(0, 8)}01`, '00:00'), to, label: 'This month' };
}

// The owner's questions in one call: how much did we earn and from where, who
// still owes us, what each car costs to run, first-try pass rate, how many
// enquiries became learners, and what to pay each instructor.
export async function dashboard(period) {
  const { from, to, label } = periodRange(period);
  const range = [from, to];
  const payLateCancels = (await getSetting('pay_for_late_cancels', true)) === true;

  const [collections, billed, perCourse, dues, firstTry, enquiries, vehicles, instructors, demand, lessons] = await Promise.all([
    query(
      `SELECT mode, sum(amount_paise)::int AS paise, count(*)::int AS payments
       FROM payment WHERE received_at >= $1 AND received_at < $2 GROUP BY mode ORDER BY mode`,
      range
    ),
    query(
      `SELECT il.kind, sum(il.amount_paise)::int AS paise
       FROM invoice_line il JOIN invoice i ON i.id = il.invoice_id
       WHERE i.issued_at >= $1 AND i.issued_at < $2 GROUP BY il.kind ORDER BY paise DESC, il.kind`,
      range
    ),
    query(
      `SELECT c.name, count(DISTINCT i.id)::int AS invoices, sum(il.amount_paise)::int AS paise
       FROM invoice_line il JOIN invoice i ON i.id = il.invoice_id
       JOIN enrollment e ON e.id = i.enrollment_id JOIN course c ON c.id = e.course_id
       WHERE il.kind <> 'GOVT_FEE' AND i.issued_at >= $1 AND i.issued_at < $2
       GROUP BY c.name ORDER BY paise DESC, c.name`,
      range
    ),
    query(
      `SELECT COALESCE(sum(due_paise), 0)::int AS paise, count(DISTINCT learner_id) FILTER (WHERE due_paise > 0)::int AS learners
       FROM invoice_balance`
    ),
    query(
      `SELECT count(*) FILTER (WHERE result = 'PASS')::int AS passed, count(*)::int AS taken
       FROM test_booking WHERE attempt_no = 1 AND result IN ('PASS', 'FAIL') AND slot_at >= $1 AND slot_at < $2`,
      range
    ),
    query(
      `SELECT source, count(*)::int AS enquiries, count(*) FILTER (WHERE status = 'ENROLLED')::int AS enrolled
       FROM enquiry WHERE created_at >= $1 AND created_at < $2 GROUP BY source ORDER BY enquiries DESC, source`,
      range
    ),
    query(
      `SELECT v.id, v.code, v.kind,
              COALESCE((SELECT sum(amount_paise) FROM fuel_log f WHERE f.vehicle_id = v.id AND f.filled_at >= $1 AND f.filled_at < $2), 0)::int AS fuel_paise,
              COALESCE((SELECT sum(cost_paise) FROM vehicle_service s WHERE s.vehicle_id = v.id
                        AND s.done_on >= ($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
                        AND s.done_on < ($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::date), 0)::int AS service_paise,
              COALESCE((SELECT sum(cost_paise) FROM incident i WHERE i.vehicle_id = v.id AND i.reported_at >= $1 AND i.reported_at < $2), 0)::int AS repair_paise,
              (SELECT count(*) FROM incident i WHERE i.vehicle_id = v.id AND i.reported_at >= $1 AND i.reported_at < $2)::int AS breakdowns,
              COALESCE((SELECT sum(extract(epoch FROM l.ends_at - l.starts_at)) / 3600 FROM lesson l
                        WHERE l.vehicle_id = v.id AND l.status = 'DONE' AND l.starts_at >= $1 AND l.starts_at < $2), 0)::float AS lesson_hours
       FROM vehicle v WHERE v.active ORDER BY v.kind, v.id`,
      range
    ),
    query(
      `SELECT i.id, p.full_name AS name, i.hourly_rate_paise,
              (COALESCE(sum(extract(epoch FROM l.ends_at - l.starts_at))
                FILTER (WHERE l.status = 'DONE' OR ($3 AND l.status IN ('LATE_CANCEL', 'NO_SHOW'))), 0) / 60)::int AS minutes,
              count(l.id) FILTER (WHERE l.status = 'DONE')::int AS lessons_done
       FROM instructor i JOIN person p ON p.id = i.person_id
       LEFT JOIN lesson l ON l.instructor_id = i.id AND l.starts_at >= $1 AND l.starts_at < $2
       GROUP BY i.id, p.full_name ORDER BY p.full_name`,
      [...range, payLateCancels]
    ),
    query(
      `SELECT extract(hour FROM l.starts_at AT TIME ZONE 'Asia/Kolkata')::int AS hour, count(*)::int AS lessons
       FROM lesson l WHERE l.status <> 'CANCELLED' AND l.kind <> 'TEST_DAY' AND l.starts_at >= $1 AND l.starts_at < $2
       GROUP BY 1 ORDER BY 1`,
      range
    ),
    query(
      `SELECT count(*) FILTER (WHERE status = 'DONE')::int AS done,
              count(*) FILTER (WHERE status = 'LATE_CANCEL')::int AS late_cancels,
              count(*) FILTER (WHERE status = 'NO_SHOW')::int AS no_shows,
              count(*) FILTER (WHERE status = 'CANCELLED' AND cancelled_by = 'SCHOOL')::int AS school_cancels
       FROM lesson WHERE starts_at >= $1 AND starts_at < $2`,
      range
    ),
  ]);

  const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);
  const enquiryTotal = sum(enquiries.rows, 'enquiries');
  const enrolledTotal = sum(enquiries.rows, 'enrolled');
  const ft = firstTry.rows[0];

  return {
    period: { key: period, label, from, to },
    totals: {
      collectedPaise: sum(collections.rows, 'paise'),
      billedPaise: sum(billed.rows, 'paise'),
      duePaise: dues.rows[0].paise,
      learnersOwing: dues.rows[0].learners,
      firstTryPassRate: ft.taken ? Math.round((100 * ft.passed) / ft.taken) : null,
      firstTryTests: ft.taken,
      enquiries: enquiryTotal,
      enrolled: enrolledTotal,
      conversionRate: enquiryTotal ? Math.round((100 * enrolledTotal) / enquiryTotal) : null,
      ...lessons.rows[0],
    },
    collections: collections.rows,
    billedByStream: billed.rows,
    incomePerCourse: perCourse.rows,
    enquiriesBySource: enquiries.rows,
    vehicles: vehicles.rows.map((v) => {
      const cost = v.fuel_paise + v.service_paise + v.repair_paise;
      return { ...v, cost_paise: cost, cost_per_lesson_hour_paise: v.lesson_hours > 0 ? Math.round(cost / v.lesson_hours) : null };
    }),
    instructorPay: instructors.rows.map((i) => ({ ...i, pay_paise: Math.round((i.minutes * i.hourly_rate_paise) / 60) })),
    demandByHour: demand.rows,
  };
}

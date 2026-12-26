-- Shared: read-path performance. No table or column changes.

-- 1. Indexes for lookups that previously scanned the whole table.
CREATE INDEX IF NOT EXISTS lesson_by_enrollment ON lesson (enrollment_id);            -- course countdown
CREATE INDEX IF NOT EXISTS lesson_by_instructor ON lesson (instructor_id, starts_at);  -- instructor day, pay
CREATE INDEX IF NOT EXISTS lesson_by_vehicle ON lesson (vehicle_id, starts_at);        -- fines, cost per car
CREATE INDEX IF NOT EXISTS payment_allocation_by_invoice ON payment_allocation (invoice_id);  -- invoice balance
CREATE INDEX IF NOT EXISTS payment_by_learner ON payment (learner_id, received_at);    -- account, history
CREATE INDEX IF NOT EXISTS enquiry_by_person ON enquiry (person_id);                   -- learner history
CREATE INDEX IF NOT EXISTS mock_attempt_by_learner ON mock_attempt (learner_id, finished_at);  -- LL readiness
CREATE INDEX IF NOT EXISTS vehicle_service_by_vehicle ON vehicle_service (vehicle_id, done_on);
CREATE INDEX IF NOT EXISTS daily_check_by_vehicle ON daily_check (vehicle_id, checked_at);
CREATE INDEX IF NOT EXISTS incident_by_vehicle ON incident (vehicle_id, reported_at);
CREATE INDEX IF NOT EXISTS message_outbox_by_created ON message_outbox (created_at);   -- newest 200 messages

-- 2. The balance views, same columns and same results, rewritten as a
-- per-row LATERAL instead of one GROUP BY over the whole table. The old form
-- made PostgreSQL total every enrolment's lessons (and every invoice's
-- payments) even when a query needed one learner. Now a lookup for one
-- learner reads only that learner's rows through the indexes above.
-- (These replace the definitions in 010_scheduling.sql and 020_enrolment_billing.sql.)

-- used + booked equals the old count of (counts_against_course OR BOOKED):
-- a lesson cannot be both.
CREATE OR REPLACE VIEW enrollment_balance AS
SELECT e.id AS enrollment_id,
       e.learner_id,
       e.lessons_included,
       c.used,
       c.booked,
       greatest(e.lessons_included - c.used - c.booked, 0) AS left_to_book
FROM enrollment e
CROSS JOIN LATERAL (
  SELECT count(*) FILTER (WHERE l.kind = 'PRACTICAL' AND l.counts_against_course)::int AS used,
         count(*) FILTER (WHERE l.kind = 'PRACTICAL' AND l.status = 'BOOKED')::int AS booked
  FROM lesson l
  WHERE l.enrollment_id = e.id
) c;

CREATE OR REPLACE VIEW invoice_balance AS
SELECT i.id AS invoice_id,
       i.learner_id,
       i.total_paise,
       a.paid::int AS paid_paise,
       (i.total_paise - a.paid)::int AS due_paise
FROM invoice i
CROSS JOIN LATERAL (
  SELECT COALESCE(sum(pa.amount_paise), 0) AS paid
  FROM payment_allocation pa
  WHERE pa.invoice_id = i.id
) a;

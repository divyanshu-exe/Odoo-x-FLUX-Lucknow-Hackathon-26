-- Additional indexes for filtering, sorting, and server-side pagination (complements 060_performance.sql).

-- Phone prefix search
CREATE INDEX IF NOT EXISTS person_phone_pattern ON person (phone text_pattern_ops);

-- Active course & background job partial indexes
CREATE INDEX IF NOT EXISTS enrollment_learner_status ON enrollment (learner_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS lesson_unbilled_extra
  ON lesson (starts_at)
  WHERE kind IN ('EXTRA', 'REFRESHER') AND counts_against_course AND price_paise > 0;
CREATE INDEX IF NOT EXISTS lesson_pending_reminder
  ON lesson (starts_at)
  WHERE status = 'BOOKED' AND reminded_at IS NULL AND kind <> 'TEST_DAY';

-- Front desk enquiries & invoices
CREATE INDEX IF NOT EXISTS enquiry_status_followup ON enquiry (status, next_followup_at);
CREATE INDEX IF NOT EXISTS enquiry_source_created ON enquiry (source, created_at DESC);
CREATE INDEX IF NOT EXISTS invoice_issued_at ON invoice (issued_at DESC);

-- Practice tests & licence timeline
CREATE INDEX IF NOT EXISTS mock_attempt_learner_started ON mock_attempt (learner_id, started_at DESC);
CREATE INDEX IF NOT EXISTS licence_case_stage_expiry ON licence_case (stage, ll_valid_till NULLS LAST);
CREATE INDEX IF NOT EXISTS test_booking_case_slot ON test_booking (licence_case_id, slot_at DESC);

-- Fleet, fines & messages outbox
CREATE INDEX IF NOT EXISTS incident_status_reported ON incident (status, reported_at DESC);
CREATE INDEX IF NOT EXISTS vehicle_usage_vehicle_out ON vehicle_usage (vehicle_id, out_at DESC);
CREATE INDEX IF NOT EXISTS traffic_fine_vehicle_offence ON traffic_fine (vehicle_id, offence_at DESC);
CREATE INDEX IF NOT EXISTS traffic_fine_status_offence ON traffic_fine (status, offence_at DESC);
CREATE INDEX IF NOT EXISTS message_outbox_status_created ON message_outbox (status, created_at DESC);

-- RBAC users & audit log
CREATE INDEX IF NOT EXISTS app_user_role_active ON app_user (role, is_active);
CREATE INDEX IF NOT EXISTS rbac_audit_log_action_allowed ON rbac_audit_log (action, allowed, created_at DESC);

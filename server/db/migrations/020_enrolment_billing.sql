-- Member B: enquiries, enrolment (consent + signature), GST invoices and payments.

CREATE TABLE enquiry (
  id                     bigserial PRIMARY KEY,
  person_id              bigint NOT NULL REFERENCES person (id),
  source                 text NOT NULL CHECK (source IN ('CALL', 'MISSED_CALL', 'WALK_IN', 'WHATSAPP', 'WEB', 'REFERRAL')),
  vehicle_wanted         text CHECK (vehicle_wanted IN ('CAR', 'SCOOTER')),  -- unknown for missed calls
  has_ll                 boolean NOT NULL DEFAULT false,
  ll_number              text CHECK (char_length(ll_number) <= 30),
  preferred_time         text CHECK (preferred_time IN ('MORNING', 'AFTERNOON', 'EVENING')),
  pickup_needed          boolean NOT NULL DEFAULT false,
  wants_woman_instructor boolean NOT NULL DEFAULT false,
  notes                  text CHECK (char_length(notes) <= 500),
  status                 text NOT NULL DEFAULT 'NEW'
                         CHECK (status IN ('NEW', 'CONTACTED', 'TRIAL_BOOKED', 'TRIAL_DONE', 'ENROLLED', 'LOST')),
  lost_reason            text,
  next_followup_at       timestamptz NOT NULL DEFAULT now() + INTERVAL '2 hours',
  created_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lost_needs_reason CHECK (status <> 'LOST' OR lost_reason IS NOT NULL),
  CONSTRAINT ll_needs_number CHECK (NOT has_ll OR ll_number IS NOT NULL)
);
CREATE INDEX enquiry_followups ON enquiry (next_followup_at) WHERE status IN ('NEW', 'CONTACTED');

-- Parent / guardian of a learner (required under 18; can be the payer).
CREATE TABLE guardian (
  id         bigserial PRIMARY KEY,
  learner_id bigint NOT NULL REFERENCES learner (id),
  person_id  bigint NOT NULL REFERENCES person (id),
  relation   text NOT NULL CHECK (relation IN ('FATHER', 'MOTHER', 'GUARDIAN', 'SPOUSE', 'OTHER')),
  is_payer   boolean NOT NULL DEFAULT true,
  UNIQUE (learner_id, person_id)
);

-- What the learner agreed to, and how. Parent view of progress needs PARENT_VIEW.
CREATE TABLE consent (
  id         bigserial PRIMARY KEY,
  person_id  bigint NOT NULL REFERENCES person (id),
  purpose    text NOT NULL CHECK (purpose IN ('ENROLMENT', 'PARENT_VIEW', 'PHOTO_STORAGE', 'MARKETING')),
  method     text NOT NULL CHECK (method IN ('SIGNATURE', 'OTP')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

-- Enrolment form signed on the phone. The hash proves the form was not changed later.
CREATE TABLE signed_form (
  id            bigserial PRIMARY KEY,
  enrollment_id bigint NOT NULL UNIQUE REFERENCES enrollment (id),
  form_json     jsonb NOT NULL,
  form_sha256   text NOT NULL CHECK (form_sha256 ~ '^[0-9a-f]{64}$'),
  signature_png text NOT NULL CHECK (signature_png LIKE 'data:image/png;base64,%' AND char_length(signature_png) < 500000),
  signed_at     timestamptz NOT NULL DEFAULT now(),
  user_agent    text
);

-- Government fees the school pays to the RTO for the learner (pure agent, not taxed).
CREATE TABLE fee_table (
  code         text PRIMARY KEY,
  description  text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  sort_order   integer NOT NULL
);
INSERT INTO fee_table (code, description, amount_paise, sort_order) VALUES
  ('LL_FEE',   'Learner''s licence fee',  15000, 1),
  ('LL_TEST',  'Learner''s licence test', 5000,  2),
  ('DL_TEST',  'Driving test fee',        30000, 3),
  ('DL_ISSUE', 'Driving licence issue',   20000, 4);

-- One counter per financial year: GST invoice numbers must be consecutive and unique per FY.
CREATE TABLE invoice_counter (
  fy      text PRIMARY KEY CHECK (fy ~ '^[0-9]{2}-[0-9]{2}$'),
  last_no integer NOT NULL CHECK (last_no > 0)
);

CREATE TABLE invoice (
  id               bigserial PRIMARY KEY,
  number           text NOT NULL UNIQUE CHECK (char_length(number) <= 16),
  fy               text NOT NULL,
  learner_id       bigint NOT NULL REFERENCES learner (id),
  enrollment_id    bigint REFERENCES enrollment (id),
  issued_at        timestamptz NOT NULL DEFAULT now(),
  taxable_paise    integer NOT NULL CHECK (taxable_paise >= 0),
  cgst_paise       integer NOT NULL CHECK (cgst_paise >= 0),
  sgst_paise       integer NOT NULL CHECK (sgst_paise >= 0),
  pure_agent_paise integer NOT NULL DEFAULT 0 CHECK (pure_agent_paise >= 0),
  total_paise      integer NOT NULL,
  CONSTRAINT invoice_total_adds_up CHECK (total_paise = taxable_paise + cgst_paise + sgst_paise + pure_agent_paise)
);
CREATE INDEX invoice_by_learner ON invoice (learner_id, issued_at);

CREATE TABLE invoice_line (
  id           bigserial PRIMARY KEY,
  invoice_id   bigint NOT NULL REFERENCES invoice (id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('COURSE', 'EXTRA_LESSON', 'REFRESHER', 'LICENCE_SERVICE', 'GOVT_FEE')),
  description  text NOT NULL,
  sac          text,
  taxable      boolean NOT NULL,
  value_paise  integer NOT NULL CHECK (value_paise >= 0),
  cgst_paise   integer NOT NULL DEFAULT 0,
  sgst_paise   integer NOT NULL DEFAULT 0,
  amount_paise integer NOT NULL,
  lesson_id    bigint REFERENCES lesson (id),
  CONSTRAINT untaxed_has_no_gst CHECK (taxable OR (cgst_paise = 0 AND sgst_paise = 0)),
  CONSTRAINT line_adds_up CHECK (amount_paise = value_paise + cgst_paise + sgst_paise)
);
-- An extra lesson can only ever be billed once.
CREATE UNIQUE INDEX invoice_line_one_per_lesson ON invoice_line (lesson_id) WHERE lesson_id IS NOT NULL;

-- Half on joining, the rest before the test.
CREATE TABLE instalment (
  id            bigserial PRIMARY KEY,
  enrollment_id bigint NOT NULL REFERENCES enrollment (id),
  seq           smallint NOT NULL CHECK (seq > 0),
  due_event     text NOT NULL CHECK (due_event IN ('ON_JOINING', 'BEFORE_TEST')),
  amount_paise  integer NOT NULL CHECK (amount_paise > 0),
  UNIQUE (enrollment_id, seq)
);

CREATE TABLE payment (
  id           bigserial PRIMARY KEY,
  learner_id   bigint NOT NULL REFERENCES learner (id),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  mode         text NOT NULL CHECK (mode IN ('CASH', 'CARD', 'UPI')),
  reference    text CHECK (char_length(reference) <= 40),
  received_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT non_cash_needs_reference CHECK (mode = 'CASH' OR reference IS NOT NULL)
);

-- Which invoice each rupee of a payment went to (oldest invoice first).
CREATE TABLE payment_allocation (
  payment_id   bigint NOT NULL REFERENCES payment (id),
  invoice_id   bigint NOT NULL REFERENCES invoice (id),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  PRIMARY KEY (payment_id, invoice_id)
);

CREATE VIEW invoice_balance AS
SELECT i.id AS invoice_id, i.learner_id, i.total_paise,
       COALESCE(sum(a.amount_paise), 0)::int AS paid_paise,
       (i.total_paise - COALESCE(sum(a.amount_paise), 0))::int AS due_paise
FROM invoice i
LEFT JOIN payment_allocation a ON a.invoice_id = i.id
GROUP BY i.id;

INSERT INTO app_setting (key, value) VALUES ('prices_include_gst', 'true');

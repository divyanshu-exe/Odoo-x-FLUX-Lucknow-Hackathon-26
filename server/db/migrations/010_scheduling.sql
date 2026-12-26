-- Member A: people, instructors, vehicles, courses and the clash-proof timetable.

CREATE TABLE person (
  id             bigserial PRIMARY KEY,
  full_name      text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 80),
  phone          text NOT NULL CHECK (phone ~ '^[6-9][0-9]{9}$'),
  dob            date CHECK (dob > DATE '1920-01-01'),
  gender         text CHECK (gender IN ('F', 'M', 'O')),
  address        text CHECK (char_length(address) <= 300),
  pickup_lat     numeric(9, 6) CHECK (pickup_lat BETWEEN -90 AND 90),
  pickup_lng     numeric(9, 6) CHECK (pickup_lng BETWEEN -180 AND 180),
  preferred_lang text NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'mr', 'hi')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT person_phone_unique UNIQUE (phone)
);
CREATE INDEX person_name_trgm ON person USING gin (full_name gin_trgm_ops);

CREATE TABLE instructor (
  id                bigserial PRIMARY KEY,
  person_id         bigint NOT NULL UNIQUE REFERENCES person (id),
  gender            text NOT NULL CHECK (gender IN ('F', 'M', 'O')),
  vehicle_kinds     text[] NOT NULL CHECK (cardinality(vehicle_kinds) > 0 AND vehicle_kinds <@ ARRAY['CAR', 'SCOOTER']),
  hourly_rate_paise integer NOT NULL CHECK (hourly_rate_paise > 0),
  active            boolean NOT NULL DEFAULT true
);

-- Instructors work fixed morning and/or evening shifts.
CREATE TABLE instructor_shift (
  instructor_id bigint NOT NULL REFERENCES instructor (id),
  starts        time NOT NULL,
  ends          time NOT NULL,
  PRIMARY KEY (instructor_id, starts),
  CHECK (starts < ends AND starts >= TIME '06:00' AND ends <= TIME '20:00')
);

CREATE TABLE vehicle (
  id           bigserial PRIMARY KEY,
  code         text NOT NULL UNIQUE,
  reg_no       text NOT NULL UNIQUE CHECK (reg_no ~ '^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$'),
  kind         text NOT NULL CHECK (kind IN ('CAR', 'SCOOTER')),
  dual_control boolean NOT NULL DEFAULT false,
  odometer_km  integer NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
  active       boolean NOT NULL DEFAULT true,
  CONSTRAINT car_needs_dual_control CHECK (kind <> 'CAR' OR dual_control)
);

CREATE TABLE course (
  id                       bigserial PRIMARY KEY,
  code                     text NOT NULL UNIQUE,
  name                     text NOT NULL,
  vehicle_kind             text NOT NULL CHECK (vehicle_kind IN ('CAR', 'SCOOTER')),
  price_paise              integer NOT NULL CHECK (price_paise > 0),
  priced_per_lesson        boolean NOT NULL DEFAULT false,
  lessons_included         integer NOT NULL CHECK (lessons_included >= 0),
  lesson_minutes           integer NOT NULL CHECK (lesson_minutes IN (30, 45, 60)),
  extra_lesson_price_paise integer NOT NULL CHECK (extra_lesson_price_paise > 0),
  includes_licence_service boolean NOT NULL DEFAULT false
);

CREATE TABLE learner (
  id                      bigserial PRIMARY KEY,
  person_id               bigint NOT NULL UNIQUE REFERENCES person (id),
  wants_woman_instructor  boolean NOT NULL DEFAULT false,
  preferred_instructor_id bigint REFERENCES instructor (id),
  parent_can_view         boolean NOT NULL DEFAULT false,
  created_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE enrollment (
  id                   bigserial PRIMARY KEY,
  learner_id           bigint NOT NULL REFERENCES learner (id),
  course_id            bigint NOT NULL REFERENCES course (id),
  price_snapshot_paise integer NOT NULL CHECK (price_snapshot_paise > 0),
  lessons_included     integer NOT NULL CHECK (lessons_included >= 0),
  status               text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
  created_at           timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_active_enrollment_per_course ON enrollment (learner_id, course_id) WHERE status = 'ACTIVE';

-- One row per bookable thing (instructor, vehicle, learner), created by triggers.
CREATE TABLE resource (
  id     bigserial PRIMARY KEY,
  kind   text NOT NULL CHECK (kind IN ('INSTRUCTOR', 'VEHICLE', 'LEARNER')),
  ref_id bigint NOT NULL,
  UNIQUE (kind, ref_id)
);

CREATE FUNCTION add_resource() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO resource (kind, ref_id) VALUES (TG_ARGV[0], NEW.id);
  RETURN NEW;
END $$;
CREATE TRIGGER instructor_resource AFTER INSERT ON instructor FOR EACH ROW EXECUTE FUNCTION add_resource('INSTRUCTOR');
CREATE TRIGGER vehicle_resource AFTER INSERT ON vehicle FOR EACH ROW EXECUTE FUNCTION add_resource('VEHICLE');
CREATE TRIGGER learner_resource AFTER INSERT ON learner FOR EACH ROW EXECUTE FUNCTION add_resource('LEARNER');

CREATE TABLE lesson (
  id                bigserial PRIMARY KEY,
  enrollment_id     bigint REFERENCES enrollment (id),
  learner_id        bigint NOT NULL REFERENCES learner (id),
  instructor_id     bigint NOT NULL REFERENCES instructor (id),
  vehicle_id        bigint NOT NULL REFERENCES vehicle (id),
  kind              text NOT NULL CHECK (kind IN ('TRIAL', 'PRACTICAL', 'EXTRA', 'REFRESHER', 'TEST_DAY')),
  starts_at         timestamptz NOT NULL,
  ends_at           timestamptz NOT NULL,
  pickup            boolean NOT NULL DEFAULT false,
  travel_before_min integer NOT NULL DEFAULT 0 CHECK (travel_before_min BETWEEN 0 AND 60),
  status            text NOT NULL DEFAULT 'BOOKED' CHECK (status IN ('BOOKED', 'DONE', 'CANCELLED', 'LATE_CANCEL', 'NO_SHOW')),
  cancelled_by      text CHECK (cancelled_by IN ('LEARNER', 'SCHOOL')),
  cancelled_at      timestamptz,
  price_paise       integer NOT NULL DEFAULT 0 CHECK (price_paise >= 0),
  booked_by         text NOT NULL DEFAULT 'STAFF' CHECK (booked_by IN ('STAFF', 'LEARNER', 'SYSTEM')),
  reminded_at       timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  -- A lesson is "used up" when done, cancelled late by the learner, or missed.
  counts_against_course boolean GENERATED ALWAYS AS (status IN ('DONE', 'LATE_CANCEL', 'NO_SHOW')) STORED,
  CONSTRAINT lesson_length CHECK (ends_at > starts_at AND ends_at - starts_at <= INTERVAL '4 hours'),
  CONSTRAINT within_school_hours CHECK (
    (starts_at AT TIME ZONE 'Asia/Kolkata')::time >= TIME '06:00'
    AND (ends_at AT TIME ZONE 'Asia/Kolkata')::time <= TIME '20:00'
    AND (starts_at AT TIME ZONE 'Asia/Kolkata')::date = (ends_at AT TIME ZONE 'Asia/Kolkata')::date),
  CONSTRAINT cancel_fields CHECK ((status IN ('CANCELLED', 'LATE_CANCEL')) = (cancelled_at IS NOT NULL))
);
CREATE INDEX lesson_by_time ON lesson (starts_at);
CREATE INDEX lesson_by_learner ON lesson (learner_id, starts_at);

-- THE key table. Every reservation of an instructor, vehicle or learner is a row:
-- lessons, sick days, garage visits, breakdowns. The EXCLUDE constraint makes
-- PostgreSQL itself refuse any two overlapping rows for the same resource, even
-- when two people press "Book" at the same moment.
CREATE TABLE resource_hold (
  id          bigserial PRIMARY KEY,
  resource_id bigint NOT NULL REFERENCES resource (id),
  slot        tstzrange NOT NULL CHECK (NOT isempty(slot)),
  lesson_id   bigint REFERENCES lesson (id) ON DELETE CASCADE,
  reason      text NOT NULL CHECK (reason IN ('LESSON', 'SICK', 'LEAVE', 'GARAGE', 'BREAKDOWN', 'PAPERS_EXPIRED')),
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT no_double_booking EXCLUDE USING gist (resource_id WITH =, slot WITH &&),
  CONSTRAINT lesson_hold_has_lesson CHECK ((reason = 'LESSON') = (lesson_id IS NOT NULL))
);
CREATE INDEX resource_hold_by_lesson ON resource_hold (lesson_id);

-- Sunrise and sunset for Pune, refreshed from Open-Meteo (daylight.js).
CREATE TABLE daylight (
  on_date    date PRIMARY KEY,
  sunrise    timestamptz NOT NULL,
  sunset     timestamptz NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

-- The course countdown is computed, never stored, so it can never drift.
CREATE VIEW enrollment_balance AS
SELECT e.id AS enrollment_id,
       e.learner_id,
       e.lessons_included,
       count(*) FILTER (WHERE l.kind = 'PRACTICAL' AND l.counts_against_course)::int AS used,
       count(*) FILTER (WHERE l.kind = 'PRACTICAL' AND l.status = 'BOOKED')::int AS booked,
       greatest(e.lessons_included
         - count(*) FILTER (WHERE l.kind = 'PRACTICAL' AND (l.counts_against_course OR l.status = 'BOOKED')), 0)::int AS left_to_book
FROM enrollment e
LEFT JOIN lesson l ON l.enrollment_id = e.id
GROUP BY e.id;

INSERT INTO app_setting (key, value) VALUES
  ('late_cancel_hours', '3'),
  ('beginner_dark_lessons', '5'),  -- first N lessons are never offered before sunrise or after sunset
  ('pickup_speed_kmh', '18');

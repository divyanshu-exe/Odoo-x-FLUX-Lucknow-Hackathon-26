-- Member D: vehicle papers, services, fuel, daily checks, breakdowns, trips and fines.

CREATE TABLE vehicle_document (
  id         bigserial PRIMARY KEY,
  vehicle_id bigint NOT NULL REFERENCES vehicle (id),
  kind       text NOT NULL CHECK (kind IN ('RC', 'INSURANCE', 'PUC', 'FITNESS', 'TAX')),
  number     text CHECK (char_length(number) <= 40),
  valid_till date NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vehicle_id, kind)
);

CREATE TABLE vehicle_service (
  id          bigserial PRIMARY KEY,
  vehicle_id  bigint NOT NULL REFERENCES vehicle (id),
  done_on     date NOT NULL,
  odometer_km integer NOT NULL CHECK (odometer_km >= 0),
  work        text NOT NULL CHECK (char_length(work) BETWEEN 3 AND 200),
  cost_paise  integer NOT NULL CHECK (cost_paise >= 0),
  next_due_km integer CHECK (next_due_km > odometer_km),
  next_due_on date CHECK (next_due_on > done_on)
);

CREATE TABLE fuel_log (
  id           bigserial PRIMARY KEY,
  vehicle_id   bigint NOT NULL REFERENCES vehicle (id),
  filled_at    timestamptz NOT NULL DEFAULT now(),
  litres       numeric(6, 2) NOT NULL CHECK (litres > 0 AND litres <= 80),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  odometer_km  integer NOT NULL CHECK (odometer_km >= 0)
);
CREATE INDEX fuel_by_vehicle ON fuel_log (vehicle_id, filled_at);

-- 5-tap check before the first pick-up of the day.
CREATE TABLE daily_check (
  id            bigserial PRIMARY KEY,
  vehicle_id    bigint NOT NULL REFERENCES vehicle (id),
  instructor_id bigint REFERENCES instructor (id),
  checked_at    timestamptz NOT NULL DEFAULT now(),
  starts_ok     boolean NOT NULL,
  dual_brake_ok boolean NOT NULL,
  lights_ok     boolean NOT NULL,
  tyres_ok      boolean NOT NULL,
  notes         text CHECK (char_length(notes) <= 300),
  passed        boolean GENERATED ALWAYS AS (starts_ok AND dual_brake_ok AND lights_ok AND tyres_ok) STORED
);

CREATE TABLE incident (
  id                bigserial PRIMARY KEY,
  vehicle_id        bigint NOT NULL REFERENCES vehicle (id),
  kind              text NOT NULL CHECK (kind IN ('WONT_START', 'BREAKDOWN', 'ACCIDENT', 'DAMAGE')),
  notes             text CHECK (char_length(notes) <= 300),
  reported_at       timestamptz NOT NULL DEFAULT now(),
  status            text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED')),
  resolved_at       timestamptz,
  cost_paise        integer NOT NULL DEFAULT 0 CHECK (cost_paise >= 0),
  lessons_moved     integer NOT NULL DEFAULT 0,
  lessons_cancelled integer NOT NULL DEFAULT 0,
  CONSTRAINT resolved_fields CHECK ((status = 'RESOLVED') = (resolved_at IS NOT NULL))
);

-- Every non-lesson trip (garage, fuel, test day) is logged, so a fine can
-- always be traced to whoever had the car. Lessons are already in the lesson table.
CREATE TABLE vehicle_usage (
  id               bigserial PRIMARY KEY,
  vehicle_id       bigint NOT NULL REFERENCES vehicle (id),
  driver_person_id bigint NOT NULL REFERENCES person (id),
  purpose          text NOT NULL CHECK (purpose IN ('GARAGE', 'FUEL', 'TEST_DAY', 'OTHER')),
  out_at           timestamptz NOT NULL DEFAULT now(),
  in_at            timestamptz,
  CONSTRAINT usage_order CHECK (in_at IS NULL OR in_at > out_at)
);
CREATE UNIQUE INDEX one_open_trip_per_vehicle ON vehicle_usage (vehicle_id) WHERE in_at IS NULL;

CREATE TABLE traffic_fine (
  id                    bigserial PRIMARY KEY,
  challan_no            text NOT NULL UNIQUE CHECK (char_length(challan_no) BETWEEN 6 AND 30),
  vehicle_id            bigint NOT NULL REFERENCES vehicle (id),
  offence_at            timestamptz NOT NULL,
  offence               text,
  amount_paise          integer NOT NULL CHECK (amount_paise > 0),
  source                text NOT NULL CHECK (source IN ('SMS', 'MANUAL')),
  raw_text              text,
  matched_lesson_id     bigint REFERENCES lesson (id),
  matched_usage_id      bigint REFERENCES vehicle_usage (id),
  responsible_person_id bigint REFERENCES person (id),
  learner_person_id     bigint REFERENCES person (id),
  status                text NOT NULL CHECK (status IN ('ASSIGNED', 'UNMATCHED', 'PAID')),
  created_at            timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_setting (key, value) VALUES ('pay_for_late_cancels', 'true');

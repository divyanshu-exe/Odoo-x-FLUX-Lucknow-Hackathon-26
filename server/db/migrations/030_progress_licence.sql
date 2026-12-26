-- Member C: skill progress, LL practice tests and the licence timeline.

CREATE TABLE skill (
  id           serial PRIMARY KEY,
  vehicle_kind text NOT NULL CHECK (vehicle_kind IN ('CAR', 'SCOOTER')),
  code         text NOT NULL UNIQUE,
  name         text NOT NULL,
  on_rto_test  boolean NOT NULL DEFAULT false,  -- part of the Pune RTO driving test
  sort_order   integer NOT NULL
);

INSERT INTO skill (vehicle_kind, code, name, on_rto_test, sort_order) VALUES
  ('CAR', 'CAR_COCKPIT', 'Cockpit drill and controls', false, 1),
  ('CAR', 'CAR_MOVE_OFF', 'Moving off and stopping', false, 2),
  ('CAR', 'CAR_STEERING', 'Steering control', false, 3),
  ('CAR', 'CAR_CLUTCH', 'Clutch control', false, 4),
  ('CAR', 'CAR_GEARS', 'Gear changes', false, 5),
  ('CAR', 'CAR_BRAKING', 'Braking and emergency stop', false, 6),
  ('CAR', 'CAR_MIRRORS', 'Mirrors and signals', false, 7),
  ('CAR', 'CAR_JUNCTIONS', 'Junctions and turns', false, 8),
  ('CAR', 'CAR_LANES', 'Lane discipline', false, 9),
  ('CAR', 'CAR_SIGNALS', 'Traffic signals and roundabouts', false, 10),
  ('CAR', 'CAR_OVERTAKING', 'Overtaking and following distance', false, 11),
  ('CAR', 'CAR_REVERSE', 'Reversing in a straight line', false, 12),
  ('CAR', 'CAR_REV_PARK', 'Reverse parking', false, 13),
  ('CAR', 'CAR_PARALLEL', 'Parallel parking', false, 14),
  ('CAR', 'CAR_HILL', 'Hill start (gradient)', true, 15),
  ('CAR', 'CAR_8_TRACK', 'Figure-8 track', true, 16),
  ('CAR', 'CAR_H_TRACK', 'H-track, forward and reverse', true, 17),
  ('CAR', 'CAR_NIGHT', 'Night driving', false, 18),
  ('CAR', 'CAR_HIGHWAY', 'Highway driving', false, 19),
  ('SCOOTER', 'TW_BALANCE', 'Balance and slow riding', false, 1),
  ('SCOOTER', 'TW_BRAKING', 'Braking', false, 2),
  ('SCOOTER', 'TW_TURNS', 'Turns and indicators', false, 3),
  ('SCOOTER', 'TW_8_TRACK', 'Figure-8 track', true, 4),
  ('SCOOTER', 'TW_TRAFFIC', 'Riding in traffic', false, 5),
  ('SCOOTER', 'TW_SAFETY', 'Helmet, pillion and safety checks', false, 6);

-- 1 = introduced, 2 = needs help, 3 = mostly on own, 4 = test-ready
CREATE TABLE lesson_skill (
  lesson_id bigint NOT NULL REFERENCES lesson (id) ON DELETE CASCADE,
  skill_id  integer NOT NULL REFERENCES skill (id),
  rating    smallint NOT NULL CHECK (rating BETWEEN 1 AND 4),
  PRIMARY KEY (lesson_id, skill_id)
);

CREATE TABLE lesson_note (
  lesson_id  bigint PRIMARY KEY REFERENCES lesson (id) ON DELETE CASCADE,
  note       text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 1000),
  written_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE question (
  id         serial PRIMARY KEY,
  lang       text NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'mr', 'hi')),
  category   text NOT NULL CHECK (category IN ('SIGNS', 'RULES', 'SAFETY', 'DOCUMENTS')),
  text       text NOT NULL,
  options    jsonb NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) BETWEEN 2 AND 4),
  answer_idx smallint NOT NULL CHECK (answer_idx >= 0),
  CONSTRAINT answer_in_range CHECK (answer_idx < jsonb_array_length(options))
);

-- Same format as the Maharashtra LL test: 15 questions, 30 seconds each, pass at 9.
CREATE TABLE mock_attempt (
  id           bigserial PRIMARY KEY,
  learner_id   bigint NOT NULL REFERENCES learner (id),
  question_ids integer[] NOT NULL CHECK (cardinality(question_ids) = 15),
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  score        smallint CHECK (score BETWEEN 0 AND 15),
  passed       boolean,
  timed_out    boolean NOT NULL DEFAULT false,
  CONSTRAINT finished_has_score CHECK ((finished_at IS NULL) = (score IS NULL))
);

CREATE TABLE attempt_answer (
  attempt_id  bigint NOT NULL REFERENCES mock_attempt (id) ON DELETE CASCADE,
  question_id integer NOT NULL REFERENCES question (id),
  chosen_idx  smallint,
  correct     boolean NOT NULL,
  PRIMARY KEY (attempt_id, question_id)
);

CREATE TABLE licence_case (
  id             bigserial PRIMARY KEY,
  learner_id     bigint NOT NULL REFERENCES learner (id),
  class          text NOT NULL CHECK (class IN ('MCWG', 'LMV')),  -- motorcycle with gear / light motor vehicle
  stage          text NOT NULL DEFAULT 'DOCS_PENDING'
                 CHECK (stage IN ('DOCS_PENDING', 'LL_APPLIED', 'LL_ISSUED', 'DL_TEST_BOOKED', 'DL_FAILED', 'DL_PASSED')),
  ll_test_on     date,
  ll_number      text CHECK (char_length(ll_number) <= 30),
  ll_issued_on   date,
  ll_valid_till  date,                                          -- as printed on the learner's licence
  dl_eligible_on date GENERATED ALWAYS AS (ll_issued_on + 30) STORED,
  last_alert_at  timestamptz,
  UNIQUE (learner_id, class),
  CONSTRAINT ll_dates_order CHECK (ll_valid_till IS NULL OR ll_valid_till > ll_issued_on),
  CONSTRAINT ll_issued_needs_dates CHECK (
    stage IN ('DOCS_PENDING', 'LL_APPLIED') OR (ll_issued_on IS NOT NULL AND ll_valid_till IS NOT NULL))
);

CREATE TABLE test_booking (
  id              bigserial PRIMARY KEY,
  licence_case_id bigint NOT NULL REFERENCES licence_case (id),
  slot_at         timestamptz NOT NULL,
  attempt_no      smallint NOT NULL CHECK (attempt_no >= 1),
  vehicle_id      bigint REFERENCES vehicle (id),
  lesson_id       bigint REFERENCES lesson (id),
  result          text CHECK (result IN ('PASS', 'FAIL', 'ABSENT')),
  failed_items    text[],
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (licence_case_id, attempt_no)
);

-- Licence rules enforced by the database itself: the driving test only from
-- day 30 of the learner's licence, before it expires, and a retest at least
-- 7 days after a failed attempt. No screen can skip these checks.
CREATE FUNCTION guard_test_booking() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  c licence_case;
  test_day date := (NEW.slot_at AT TIME ZONE 'Asia/Kolkata')::date;
  last_fail timestamptz;
BEGIN
  SELECT * INTO c FROM licence_case WHERE id = NEW.licence_case_id;
  IF c.ll_issued_on IS NULL THEN
    RAISE EXCEPTION 'The learner''s licence has not been issued yet.' USING ERRCODE = 'check_violation';
  END IF;
  IF test_day < c.dl_eligible_on THEN
    RAISE EXCEPTION 'Driving test allowed only from % (30 days after the learner''s licence).',
      to_char(c.dl_eligible_on, 'DD Mon YYYY') USING ERRCODE = 'check_violation';
  END IF;
  IF test_day > c.ll_valid_till THEN
    RAISE EXCEPTION 'The learner''s licence expires on %. Book the test before that.',
      to_char(c.ll_valid_till, 'DD Mon YYYY') USING ERRCODE = 'check_violation';
  END IF;
  SELECT max(slot_at) INTO last_fail FROM test_booking
   WHERE licence_case_id = NEW.licence_case_id AND result = 'FAIL' AND id IS DISTINCT FROM NEW.id;
  IF last_fail IS NOT NULL AND NEW.slot_at < last_fail + INTERVAL '7 days' THEN
    RAISE EXCEPTION 'A retest is allowed from % (7 days after the failed attempt).',
      to_char(last_fail + INTERVAL '7 days', 'DD Mon YYYY') USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER test_booking_guard BEFORE INSERT OR UPDATE OF slot_at ON test_booking
  FOR EACH ROW EXECUTE FUNCTION guard_test_booking();

INSERT INTO app_setting (key, value) VALUES
  ('review_link', '"https://search.google.com/local/writereview?placeid=YOUR_GOOGLE_PLACE_ID"');

-- LL question bank (English). Answers follow the Motor Vehicles Act and the
-- Rules of the Road Regulations. Add Marathi/Hindi rows with lang = 'mr'/'hi'.
INSERT INTO question (category, text, options, answer_idx) VALUES
  ('SIGNS', 'A red octagonal sign at a junction means:', '["Stop", "Give way", "No entry", "Slow down"]', 0),
  ('SIGNS', 'An inverted triangle with a red border at a junction means:', '["Stop", "Give way to traffic on the main road", "Road closed", "Hospital ahead"]', 1),
  ('SIGNS', 'A red circle with a white horizontal bar means:', '["No parking", "No entry", "One way", "Speed limit ends"]', 1),
  ('SIGNS', 'A red-bordered circle with a crossed-out horn means:', '["Horn prohibited", "Horn compulsory", "Hospital ahead", "School ahead"]', 0),
  ('SIGNS', 'A blue circle with a white bicycle means:', '["Cycles prohibited", "Compulsory cycle track", "Cycle repair shop", "Cycle crossing ahead"]', 1),
  ('SIGNS', 'A triangular sign with a red border is a:', '["Mandatory sign", "Cautionary (warning) sign", "Informatory sign", "Parking sign"]', 1),
  ('SIGNS', 'A blue rectangular sign with the letter "P" means:', '["Parking allowed", "Police station", "Petrol pump", "No parking"]', 0),
  ('SIGNS', 'A red-bordered circle showing two cars side by side means:', '["Overtaking prohibited", "Two-way traffic", "Car parking", "Narrow bridge"]', 0),
  ('SIGNS', 'A red-bordered circle with the number 50 means:', '["Minimum speed 50 km/h", "Maximum speed 50 km/h", "Next town in 50 km", "Road number 50"]', 1),
  ('SIGNS', 'A red-bordered circle with a crossed-out U-shaped arrow means:', '["U-turn prohibited", "U-turn ahead", "Roundabout ahead", "Right turn only"]', 0),
  ('RULES', 'At an uncontrolled junction, you should give way to vehicles coming from:', '["Your left", "Your right", "Behind you", "Nobody, if you are faster"]', 1),
  ('RULES', 'You may overtake a vehicle from the left only when:', '["The road is wide", "Its driver has signalled a right turn and moved to the centre of the road", "You are in a hurry", "It is a two-wheeler"]', 1),
  ('RULES', 'When an ambulance with a siren approaches, you should:', '["Speed up to stay ahead", "Move to the side and let it pass", "Stop in the middle of the road", "Follow it closely"]', 1),
  ('RULES', 'Overtaking is not allowed when:', '["The road ahead is not clearly visible", "You are on a highway", "It is daytime", "The vehicle ahead is slow"]', 0),
  ('RULES', 'An amber (yellow) traffic light means:', '["Speed up to cross", "Stop if you can do so safely; the light will turn red", "Go without caution", "Pedestrians may cross"]', 1),
  ('RULES', 'A flashing red traffic light means:', '["Stop, then go when it is safe", "Signal is broken, drive on", "Slow down without stopping", "Road closed"]', 0),
  ('RULES', 'Driving with blood alcohol above which limit is an offence?', '["30 mg per 100 ml of blood", "80 mg per 100 ml of blood", "100 mg per 100 ml of blood", "Any amount is fine if you feel fine"]', 0),
  ('RULES', 'When another vehicle is overtaking you, you should:', '["Increase your speed", "Not increase speed and keep to the left", "Move to the right", "Flash your headlights"]', 1),
  ('RULES', 'Using a hand-held mobile phone while driving is:', '["Allowed at low speed", "Allowed at a red light", "An offence", "Allowed for short calls"]', 2),
  ('RULES', 'A learner''s licence holder driving a car must:', '["Drive alone", "Show an L sign and have a licensed instructor or driver beside them", "Drive only on highways", "Drive only at night"]', 1),
  ('RULES', 'At night, dip your headlights when:', '["The road is empty", "A vehicle comes from the opposite direction", "You are overtaking", "You are parking"]', 1),
  ('RULES', 'You must not park:', '["Near a junction, a bend or a pedestrian crossing", "In a marked parking area", "In a parking lot", "Where a parking sign allows it"]', 0),
  ('SAFETY', 'Pedestrians are waiting at a zebra crossing. You should:', '["Sound the horn and pass", "Slow down and stop to let them cross", "Speed up to pass first", "Flash your headlights"]', 1),
  ('SAFETY', 'On a two-wheeler, a helmet is compulsory for:', '["Only the rider", "Only on highways", "Both the rider and the pillion rider", "Only riders under 18"]', 2),
  ('SAFETY', 'In a car, seat belts must be worn by:', '["Only the driver", "The driver and front passenger only", "The driver and all passengers", "Nobody in city traffic"]', 2),
  ('SAFETY', 'At an unmanned railway level crossing, the driver should:', '["Cross quickly", "Stop, look both ways and cross only when no train is coming", "Sound the horn and cross", "Follow the vehicle ahead closely"]', 1),
  ('SAFETY', 'If your vehicle is in an accident that injures someone, you should:', '["Leave quickly", "Get medical help for the injured and report to the nearest police station", "Wait for the vehicle owner", "Only tell the insurance company"]', 1),
  ('SAFETY', 'Near a school, you should:', '["Drive slowly and watch for children", "Use the horn continuously", "Overtake quickly", "Drive at normal speed"]', 0),
  ('DOCUMENTS', 'While driving a private car you must carry (on paper or in DigiLocker / mParivahan):', '["Only the driving licence", "Driving licence, registration, insurance and PUC certificates", "Only the insurance", "Only an Aadhaar card"]', 1),
  ('DOCUMENTS', 'A learner''s licence is valid for:', '["1 month", "6 months", "1 year", "5 years"]', 1),
  ('DOCUMENTS', 'The minimum age for a licence to drive a private car is:', '["16 years", "18 years", "20 years", "21 years"]', 1),
  ('DOCUMENTS', 'After getting a learner''s licence, the earliest you can take the driving test is:', '["The next day", "After 7 days", "After 30 days", "After 6 months"]', 2);

-- Member A / System-wide: Role-Based Access Control (users, permissions, audit log).

CREATE TABLE app_user (
  id            bigserial PRIMARY KEY,
  username      text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9._-]{3,40}$'),
  full_name     text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 80),
  phone         text UNIQUE CHECK (phone IS NULL OR phone ~ '^[6-9][0-9]{9}$'),
  email         text UNIQUE CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('OWNER', 'STAFF', 'INSTRUCTOR', 'LEARNER')),
  instructor_id bigint UNIQUE REFERENCES instructor (id) ON DELETE SET NULL,
  learner_id    bigint UNIQUE REFERENCES learner (id) ON DELETE SET NULL,
  is_active     boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT role_link_check CHECK (
    (role = 'INSTRUCTOR' OR instructor_id IS NULL)
    AND (role = 'LEARNER' OR learner_id IS NULL)
  )
);

CREATE TABLE rbac_role_permission (
  role       text NOT NULL CHECK (role IN ('OWNER', 'STAFF', 'INSTRUCTOR', 'LEARNER')),
  permission text NOT NULL CHECK (char_length(btrim(permission)) BETWEEN 3 AND 60),
  PRIMARY KEY (role, permission)
);

CREATE TABLE rbac_audit_log (
  id         bigserial PRIMARY KEY,
  user_id    bigint REFERENCES app_user (id) ON DELETE SET NULL,
  actor_role text,
  action     text NOT NULL,
  target     text,
  allowed    boolean NOT NULL DEFAULT true,
  ip_address text,
  meta       jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rbac_audit_log_created ON rbac_audit_log (created_at DESC);

INSERT INTO rbac_role_permission (role, permission) VALUES
  -- OWNER: full access across every module and RBAC administration
  ('OWNER', 'scheduling:read'),
  ('OWNER', 'scheduling:book'),
  ('OWNER', 'scheduling:manage'),
  ('OWNER', 'enrolment:read'),
  ('OWNER', 'enrolment:write'),
  ('OWNER', 'billing:read'),
  ('OWNER', 'billing:write'),
  ('OWNER', 'progress:read'),
  ('OWNER', 'progress:rate'),
  ('OWNER', 'progress:practice'),
  ('OWNER', 'progress:parent_link'),
  ('OWNER', 'licence:read'),
  ('OWNER', 'licence:manage'),
  ('OWNER', 'fleet:read'),
  ('OWNER', 'fleet:check'),
  ('OWNER', 'fleet:manage'),
  ('OWNER', 'fines:manage'),
  ('OWNER', 'messages:manage'),
  ('OWNER', 'dashboard:view'),
  ('OWNER', 'rbac:manage'),

  -- STAFF: front desk, scheduling, billing, licence coordination, vehicle check & outbox
  ('STAFF', 'scheduling:read'),
  ('STAFF', 'scheduling:book'),
  ('STAFF', 'scheduling:manage'),
  ('STAFF', 'enrolment:read'),
  ('STAFF', 'enrolment:write'),
  ('STAFF', 'billing:read'),
  ('STAFF', 'billing:write'),
  ('STAFF', 'progress:read'),
  ('STAFF', 'progress:practice'),
  ('STAFF', 'progress:parent_link'),
  ('STAFF', 'licence:read'),
  ('STAFF', 'licence:manage'),
  ('STAFF', 'fleet:read'),
  ('STAFF', 'fleet:check'),
  ('STAFF', 'messages:manage'),

  -- INSTRUCTOR: timetable viewing, rating own lessons, learner progress, vehicle daily checks & trips
  ('INSTRUCTOR', 'scheduling:read'),
  ('INSTRUCTOR', 'progress:read'),
  ('INSTRUCTOR', 'progress:rate'),
  ('INSTRUCTOR', 'fleet:read'),
  ('INSTRUCTOR', 'fleet:check'),

  -- LEARNER: self-service booking, own progress, parent link, and LL mock tests
  ('LEARNER', 'scheduling:read'),
  ('LEARNER', 'scheduling:book'),
  ('LEARNER', 'progress:read'),
  ('LEARNER', 'progress:practice'),
  ('LEARNER', 'progress:parent_link')
ON CONFLICT DO NOTHING;

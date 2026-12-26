-- Shared foundation used by every module.
CREATE EXTENSION IF NOT EXISTS btree_gist;  -- lets one EXCLUDE constraint combine "=" on ids with "&&" on time ranges
CREATE EXTENSION IF NOT EXISTS pg_trgm;     -- fuzzy name search ("Arav" finds "Aarav")

-- School-wide settings (key -> JSON value)
CREATE TABLE app_setting (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

-- Outbox: every SMS / WhatsApp message is stored here first, then sent by a worker.
CREATE TABLE message_outbox (
  id         bigserial PRIMARY KEY,
  to_phone   text NOT NULL CHECK (to_phone ~ '^[6-9][0-9]{9}$'),
  lang       text NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'mr', 'hi')),
  template   text NOT NULL,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 640),
  send_after timestamptz NOT NULL DEFAULT now(),
  status     text NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENT', 'FAILED')),
  attempts   integer NOT NULL DEFAULT 0,
  sent_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX message_outbox_queued ON message_outbox (send_after) WHERE status = 'QUEUED';

INSERT INTO app_setting (key, value) VALUES
  ('school', '{"name": "FirstGear Driving School", "city": "Pune", "address": "Shivajinagar, Pune 411005",
               "lat": 18.5308, "lng": 73.8475, "managerPhone": "9822000000",
               "gstin": "27ABCDE1234F1Z5", "upiId": "firstgear@upi"}');

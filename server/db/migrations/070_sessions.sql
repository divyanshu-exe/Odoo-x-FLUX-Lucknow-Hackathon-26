-- Sign-in sessions can end before their 7 days are up.
-- Every sign-in token carries the user's session_version: raising it (password
-- changed or reset) ends all of that user's sessions at once. Signing out
-- stores the token's id here until the token would have expired anyway.
ALTER TABLE app_user ADD COLUMN session_version integer NOT NULL DEFAULT 0;

CREATE TABLE revoked_token (
  jti        text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX revoked_token_expires ON revoked_token (expires_at);

-- Profile photo storage (compressed data URLs, matching signature_png pattern).
ALTER TABLE app_user
  ADD COLUMN IF NOT EXISTS avatar_url text
  CHECK (
    avatar_url IS NULL
    OR (avatar_url ~ '^data:image/(png|jpeg|jpg|webp);base64,' AND char_length(avatar_url) <= 700000)
  );

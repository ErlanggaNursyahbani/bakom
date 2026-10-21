-- Avatars: official photos and institution logos from Wikimedia Commons.
-- Images are static files under web/public/avatars/; data/seed/avatars.json maps them to rows.
-- *_path holds the public URL path (e.g. /avatars/officials/prabowo-subianto.webp).
-- *_credit holds "<artist>, <license>, Wikimedia Commons"; the UI prefixes "Foto: " / "Logo: ".
-- See docs/avatars.md for attribution and fallback rules.

ALTER TABLE officials
  ADD COLUMN IF NOT EXISTS avatar_path text,
  ADD COLUMN IF NOT EXISTS avatar_credit text,
  ADD COLUMN IF NOT EXISTS avatar_source_url text;

ALTER TABLE institutions
  ADD COLUMN IF NOT EXISTS logo_path text,
  ADD COLUMN IF NOT EXISTS logo_credit text,
  ADD COLUMN IF NOT EXISTS logo_source_url text;

-- Temporary passwords (set by an admin on create / reset) must be changed by the user and expire
-- after 72 h (ASVS 5.0 6.4.1). Existing rows default to false: no forced change for current accounts.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

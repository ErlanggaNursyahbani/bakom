-- 4-eyes publishing on by default (docs/KNOWN-ISSUES.md). Only flips the untouched
-- v1 default; a value an admin already saved (version > 1) is left alone.
UPDATE settings
   SET value = '{"enabled": true}'::jsonb, version = version + 1, updated_at = now()
 WHERE key = 'four_eyes' AND version = 1 AND updated_by IS NULL;

INSERT INTO settings_history (key, version, value)
SELECT key, version, value FROM settings
 WHERE key = 'four_eyes' AND version = 2 AND updated_by IS NULL
ON CONFLICT (key, version) DO NOTHING;

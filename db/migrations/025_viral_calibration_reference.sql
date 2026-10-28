-- Viral Meter follows the client's reference method (score.py docstring, pipeline/README.md Calibration):
-- VM = 0,6 x indeks viral (berita 24 jam, unggahan 24 jam, interaksi video 48 jam; log, against the board)
--      + 0,4 x momentum (unggahan 6 jam vs 6 jam yang sama kemarin) + 5 bila ada pemicu terjadwal.
-- Writes a new viral_calibration version in the new shape; score.py DEFAULT_CAL and viral.ts
-- DEFAULT_VIRAL_CALIBRATION mirror it. Rows of the old shape (no "method") are ignored by both until this runs.
-- `triggers` = [{"issue": key, "from": "YYYY-MM-DD", "to": "YYYY-MM-DD", "label": "..."}], set by an analyst.
UPDATE settings
   SET value = '{"method": "reference-2026-10", "wViral": 0.6, "triggerBonus": 5, "momentumMinVolume": 10,
                 "triggers": []}'::jsonb,
       version = version + 1, updated_at = now()
 WHERE key = 'viral_calibration' AND NOT (value ? 'method');

INSERT INTO settings (key, value) VALUES
  ('viral_calibration', '{"method": "reference-2026-10", "wViral": 0.6, "triggerBonus": 5, "momentumMinVolume": 10,
    "triggers": []}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO settings_history (key, version, value)
SELECT key, version, value FROM settings WHERE key = 'viral_calibration'
ON CONFLICT (key, version) DO NOTHING;

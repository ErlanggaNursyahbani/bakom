-- Viral Meter calibration (pipeline/README.md, Calibration). Versioned like every setting; the pipeline
-- (score.py DEFAULT_CAL) and the web (viral.ts DEFAULT_VIRAL_CALIBRATION) mirror this v1 value.
INSERT INTO settings (key, value) VALUES
  ('viral_calibration', '{"historyDays": 30, "minHistoryDays": 3, "minHistoryPoints": 30, "lowPct": 10, "highPct": 95,
    "share": {"floorHigh": 0.06, "fallback": [0.005, 0.15]}, "reach": {"floorHigh": 0.08, "fallback": [0.01, 0.2]},
    "wArticles": 0.5, "wViral": 0.5, "base": 17.7, "span": 82.4}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO settings_history (key, version, value)
SELECT key, version, value FROM settings WHERE key = 'viral_calibration'
ON CONFLICT (key, version) DO NOTHING;

-- A rescore after a recalibration is not news: `SET LOCAL bakom.suppress_notifications = 'on'` in the
-- writing transaction skips the issue alerts (score.write(quiet=True)). Unset or anything else: unchanged.
CREATE OR REPLACE FUNCTION issue_snapshots_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF current_setting('bakom.suppress_notifications', true) = 'on' THEN RETURN NULL; END IF;
  PERFORM notify_issue_change(NEW);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- A notification problem must never fail the pipeline's scoring insert.
  RAISE WARNING 'issue_snapshots_notify: %', SQLERRM;
  RETURN NULL;
END;
$$;

-- Notification centre (top-bar bell). One row per recipient. Producers:
--   isu     trigger on issue_snapshots (an issue newly reaches tier red or level Siaga/Krisis)
--   sistem  trigger on pipeline_runs (a run fails; admins only)
--   laporan brief workflow server actions (lib/queries/notifications.ts)
--   akun    admin user actions (lib/queries/notifications.ts)
-- dedupe_key (nullable) makes producer inserts idempotent per recipient: ON CONFLICT DO NOTHING.
CREATE TABLE notifications (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        text NOT NULL CHECK (type IN ('isu', 'laporan', 'sistem', 'akun')),
  title       text NOT NULL,
  body        text,
  context     text,
  link        text,
  meta        jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz,
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX notifications_user_idx ON notifications (user_id, read_at, created_at DESC);

-- Fan out one notification to every active user (or every active admin). Called from the SECURITY DEFINER
-- trigger functions below, so it runs with the owner's rights even when the pipeline role fired the trigger.
CREATE FUNCTION notify_users(p_type text, p_title text, p_body text, p_context text, p_link text, p_meta jsonb,
                             p_dedupe text, p_admins_only boolean, p_at timestamptz DEFAULT now())
RETURNS void LANGUAGE sql SET search_path = public, pg_temp AS $$
  INSERT INTO notifications (user_id, type, title, body, context, link, meta, dedupe_key, created_at)
  SELECT u.id, p_type, p_title, p_body, p_context, p_link, p_meta, p_dedupe, p_at
  FROM users u
  WHERE u.active AND (NOT p_admins_only OR u.role = 'admin')
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;
$$;
REVOKE EXECUTE ON FUNCTION notify_users(text, text, text, text, text, jsonb, text, boolean, timestamptz) FROM PUBLIC;

-- id-ID number: 79.5 -> '79,5'
CREATE FUNCTION notify_num(n numeric) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT replace(to_char(n, 'FM990.0'), '.', ',');
$$;

-- Issue alert for one snapshot, compared with the issue's previous edition. Separate from the trigger so a
-- seed/replay can call it with an explicit timestamp.
CREATE FUNCTION notify_issue_change(s issue_snapshots, p_at timestamptz DEFAULT now())
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  prev  issue_snapshots%ROWTYPE;
  label text;
  body  text;
  lvl   jsonb := '{"waspada": 1, "siaga": 2, "krisis": 3}';
  link  text := '/isu/' || s.issue_key || '?d=' || s.edition_date;
BEGIN
  -- Backfills of old editions must not flood everyone's bell.
  IF s.edition_date < (now() AT TIME ZONE 'Asia/Jakarta')::date - 2 THEN RETURN; END IF;
  SELECT * INTO prev FROM issue_snapshots
   WHERE issue_key = s.issue_key AND edition_date < s.edition_date
   ORDER BY edition_date DESC LIMIT 1;
  SELECT coalesce(nullif(short_name, ''), name) INTO label FROM issues WHERE key = s.issue_key;
  body := 'VM ' || coalesce(notify_num(s.vm), '—')
       || CASE WHEN s.vm IS NOT NULL AND prev.vm IS NOT NULL
               THEN ' (' || CASE WHEN s.vm >= prev.vm THEN '+' ELSE '−' END || notify_num(abs(s.vm - prev.vm))
                    || ' dari edisi sebelumnya)' ELSE '' END
       || CASE WHEN s.kontra_pct IS NOT NULL THEN ' · kontra ' || notify_num(s.kontra_pct) || '%' ELSE '' END
       || '.';

  IF s.tier = 'red' AND prev.tier IS DISTINCT FROM 'red' THEN
    PERFORM notify_users('isu', label || ' naik ke tier Tinggi', body, label, link,
      jsonb_build_object('issue_key', s.issue_key, 'edition_date', s.edition_date, 'change', 'tier', 'vm', s.vm),
      'isu:' || s.issue_key || ':' || s.edition_date || ':tier', false, p_at);
  END IF;

  IF coalesce((lvl ->> s.level)::int, 0) >= 2
     AND coalesce((lvl ->> s.level)::int, 0) > coalesce((lvl ->> prev.level)::int, 0) THEN
    PERFORM notify_users('isu', label || ' naik ke level ' || initcap(s.level), body, label, link,
      jsonb_build_object('issue_key', s.issue_key, 'edition_date', s.edition_date, 'change', 'level', 'level', s.level, 'vm', s.vm),
      'isu:' || s.issue_key || ':' || s.edition_date || ':level', false, p_at);
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION notify_issue_change(issue_snapshots, timestamptz) FROM PUBLIC;

CREATE FUNCTION issue_snapshots_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM notify_issue_change(NEW);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- A notification problem must never fail the pipeline's scoring insert.
  RAISE WARNING 'issue_snapshots_notify: %', SQLERRM;
  RETURN NULL;
END;
$$;
CREATE TRIGGER issue_snapshots_notify AFTER INSERT ON issue_snapshots
  FOR EACH ROW EXECUTE FUNCTION issue_snapshots_notify();

-- System alert for a failed pipeline run: admins only, at most one per flow per hour.
CREATE FUNCTION notify_run_failed(r pipeline_runs, p_at timestamptz DEFAULT now())
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM notify_users('sistem', 'Pipeline ' || r.flow || ' gagal',
    left(coalesce(nullif(r.error, ''), 'Proses berhenti tanpa pesan galat.'), 280), 'Sistem', '/admin/kesehatan',
    jsonb_build_object('run_id', r.id, 'flow', r.flow),
    'sistem:' || r.flow || ':' || to_char(date_trunc('hour', p_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24'), true, p_at);
END;
$$;
REVOKE EXECUTE ON FUNCTION notify_run_failed(pipeline_runs, timestamptz) FROM PUBLIC;

CREATE FUNCTION pipeline_runs_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status = 'failed' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'failed') THEN
    PERFORM notify_run_failed(NEW);
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'pipeline_runs_notify: %', SQLERRM;
  RETURN NULL;
END;
$$;
CREATE TRIGGER pipeline_runs_notify AFTER INSERT OR UPDATE OF status ON pipeline_runs
  FOR EACH ROW EXECUTE FUNCTION pipeline_runs_notify();

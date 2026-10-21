-- Least-privilege role for the pipeline (created by deploy/postgres/init/10-roles.sh). The pipeline parses
-- untrusted internet input, so it gets DML only on the tables it fills and nothing on users, briefs or
-- audit_log. Skipped where the role doesn't exist (dev, test), like 004.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bakom_pipeline') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON articles, series, series_meta, editions, issue_snapshots, pipeline_runs, source_status TO bakom_pipeline;
    GRANT SELECT ON issues, settings TO bakom_pipeline;
    -- Retention: delete expired sessions / old login attempts, reading only the column the WHERE needs.
    GRANT SELECT (expires_at), DELETE ON sessions TO bakom_pipeline;
    GRANT SELECT (ts), DELETE ON login_attempts TO bakom_pipeline;
    GRANT USAGE, SELECT ON SEQUENCE articles_id_seq, pipeline_runs_id_seq TO bakom_pipeline;
  END IF;
END $$;

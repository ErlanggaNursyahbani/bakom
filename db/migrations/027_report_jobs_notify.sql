-- Generate laporan starts at once: a queued job wakes the report worker (LISTEN report_jobs) instead of waiting for
-- its next poll. The worker still polls as a fallback.
CREATE OR REPLACE FUNCTION report_jobs_notify() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('report_jobs', NEW.id::text);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS report_jobs_notify ON report_jobs;
CREATE TRIGGER report_jobs_notify AFTER INSERT OR UPDATE OF status ON report_jobs
  FOR EACH ROW WHEN (NEW.status = 'queued') EXECUTE FUNCTION report_jobs_notify();

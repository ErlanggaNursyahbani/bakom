-- On-demand reports from "Generate" on /laporan (Laporan v2). The web queues a job; the worker
-- (pipeline/bakom_pipeline/reports/worker.py, the iMac in production) claims it, builds the report and writes progress
-- and the result back to the same row. A finished report is private to its requester until Terbitkan sends it for
-- approval (in_review); a reviewer (setujui_terbitkan_laporan, not the requester) publishes or rejects it.
-- Daily automatic reports stay in generated_reports (021).
CREATE TABLE report_jobs (
  id               bigserial PRIMARY KEY,
  kind             text NOT NULL CHECK (kind IN ('daily_lite', 'media_v2', 'pejabat', 'topik')),
  edition_date     date NOT NULL,
  params           jsonb NOT NULL DEFAULT '{}',   -- pejabat: {issue}; topik: {request}
  requested_by     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status           text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  stage            text CHECK (stage IN ('data', 'narasi', 'html', 'pdf')),
  progress         smallint NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  error            text,
  -- result (status = 'done')
  filename         text CHECK (filename ~ '^[A-Za-z0-9_.-]{1,120}\.pdf$'),
  pdf              bytea,
  html             text,                          -- self-contained; the preview iframe
  data             jsonb,
  summary          text,                          -- the WhatsApp text sent with the PDF
  narrative_source text CHECK (narrative_source IN ('llm', 'template')),
  sample           boolean NOT NULL DEFAULT false, -- built from a fixture, not the DB (no builder yet)
  -- publication
  publication      text NOT NULL DEFAULT 'private' CHECK (publication IN ('private', 'in_review', 'published', 'rejected')),
  submitted_at     timestamptz,
  reviewed_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  published_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  started_at       timestamptz,
  finished_at      timestamptz,
  CHECK ((status = 'done') = (pdf IS NOT NULL)),
  CHECK (publication = 'private' OR status = 'done'),
  CHECK ((publication = 'published') = (published_at IS NOT NULL))
);
CREATE INDEX report_jobs_requester_idx ON report_jobs (requested_by, created_at DESC);
CREATE INDEX report_jobs_queue_idx ON report_jobs (created_at) WHERE status IN ('queued', 'running');
CREATE INDEX report_jobs_shared_idx ON report_jobs (publication, created_at DESC) WHERE publication <> 'private';

-- Same least-privilege pattern as 012/021. The worker claims and finishes jobs; it never creates them.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bakom_pipeline') THEN
    GRANT SELECT, UPDATE, DELETE ON report_jobs TO bakom_pipeline;
  END IF;
END $$;

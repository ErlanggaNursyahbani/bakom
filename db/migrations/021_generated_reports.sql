-- Daily PDF reports built by the pipeline (pipeline/bakom_pipeline/reports/): Daily Brief, Media Summary and
-- Media Summary MBG/BGN, one row per kind and edition date. The pipeline stores a 'draft' (reports/store.py; a
-- rebuild replaces a draft or rejected row, never a published one), an Admin publishes or rejects it on /laporan,
-- and the web serves the stored PDF (/api/laporan-harian/...). delivered_at = sent to Lark (reports/deliver.py).
-- Pruned by store.py: 30 days, published 90 days.
CREATE TABLE generated_reports (
  id               bigserial PRIMARY KEY,
  kind             text NOT NULL CHECK (kind IN ('daily', 'media', 'mbg')),
  edition_date     date NOT NULL,
  status           text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'rejected')),
  -- served as the download name: keep it header-safe
  filename         text NOT NULL CHECK (filename ~ '^[A-Za-z0-9_.-]{1,120}\.pdf$'),
  pdf              bytea NOT NULL,
  sha256           text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes       int NOT NULL CHECK (size_bytes > 0),
  data             jsonb NOT NULL,
  narrative_source text NOT NULL CHECK (narrative_source IN ('llm', 'template')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  published_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  published_at     timestamptz,
  delivered_at     timestamptz,
  UNIQUE (kind, edition_date),
  CHECK ((status = 'published') = (published_at IS NOT NULL))
);

-- Same least-privilege pattern as 012. No-op where the role doesn't exist (dev, test).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bakom_pipeline') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON generated_reports TO bakom_pipeline;
    GRANT USAGE, SELECT ON SEQUENCE generated_reports_id_seq TO bakom_pipeline;
  END IF;
END $$;

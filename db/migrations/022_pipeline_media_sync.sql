-- The pipeline fills the /media dashboard rows of its own editions (pipeline/bakom_pipeline/reports/media_sync.py).
-- series.provenance marks the points it wrote ({"pipeline": "media-sync", ...}); curated points (seed) keep null, and
-- the pipeline only ever replaces a point whose provenance has 'pipeline'. clusters/outlet_stats already have provenance.
ALTER TABLE series ADD COLUMN provenance jsonb;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bakom_pipeline') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON clusters, outlet_stats TO bakom_pipeline;
    GRANT SELECT, INSERT ON media_outlets TO bakom_pipeline;
  END IF;
END $$;

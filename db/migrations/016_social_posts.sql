-- Social media posts pulled by the Apify connector (pipeline/bakom_pipeline/apify.py, locked by default).
-- Citizens are pseudonymised at ingest: author_hash is HMAC-SHA256 with CITIZEN_HMAC_KEY (privacy.py);
-- author_handle is only filled for verified or allowlisted accounts (officials, institutions, media).
CREATE TABLE social_posts (
  id               bigserial PRIMARY KEY,
  platform         text NOT NULL CHECK (platform IN ('tiktok', 'instagram')),
  external_id      text NOT NULL,           -- the platform's post id
  url              text,                    -- never carries a citizen's handle
  text             text,                    -- caption with @mentions, e-mails and phone numbers removed
  author_hash      text NOT NULL,
  author_handle    text,                    -- NULL for private citizens
  author_verified  boolean NOT NULL DEFAULT false,
  published_at     timestamptz,
  likes            bigint,
  comments         bigint,
  shares           bigint,
  views            bigint,
  issue_key        text REFERENCES issues(key) ON DELETE SET NULL,
  hashtags         text[] NOT NULL DEFAULT '{}',
  provenance       jsonb NOT NULL,          -- {actor, apify_run_id, fetched_at, query}
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, external_id)
);
CREATE INDEX social_posts_published_idx ON social_posts (published_at DESC);
CREATE INDEX social_posts_issue_idx ON social_posts (issue_key, published_at DESC);

-- Same least-privilege pattern as 012. No-op where the role doesn't exist (dev, test).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bakom_pipeline') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON social_posts TO bakom_pipeline;
    GRANT USAGE, SELECT ON SEQUENCE social_posts_id_seq TO bakom_pipeline;
  END IF;
END $$;

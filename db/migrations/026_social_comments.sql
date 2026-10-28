-- Comments on the top social posts per issue, for PRS (Public Reaction Score): pulled by the comment collector
-- (pipeline/bakom_pipeline/comments.py, off by default: settings 'prs_comments'.enabled = false).
-- Same privacy rules as social_posts (016): author_hash = HMAC-SHA256(CITIZEN_HMAC_KEY, handle), never the handle;
-- text loses @mentions, e-mails and phone numbers. Stored raw (no dedup / per-account cap): the cleaning rules of
-- the reference (max 3 per account, 20 per post, template "B" and irrelevant "I" dropped) apply at label/score time.
CREATE TABLE social_comments (
  id            bigserial PRIMARY KEY,
  post_id       bigint NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE,
  platform      text NOT NULL,
  external_id   text NOT NULL,           -- the platform's comment id
  text          text,
  author_hash   text,
  likes         int,
  published_at  timestamptz,             -- YouTube gives relative times only ("3 days ago"): approximate there
  issue_key     text REFERENCES issues(key) ON DELETE SET NULL,  -- the post's issue
  stance        numeric(4,3) CHECK (stance BETWEEN -1 AND 1),  -- toward the government, NULL until labelled
  provenance    jsonb NOT NULL DEFAULT '{}',  -- {actor, apify_run_id, fetched_at, parent_id, by_post_author, ...,
                                              --  label: {model, class: P|K|N|I|B, about_government}}
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, external_id)
);
CREATE INDEX social_comments_issue_idx ON social_comments (issue_key, published_at DESC);
CREATE INDEX social_comments_post_idx ON social_comments (post_id);

-- Same least-privilege pattern as 016. No-op where the role doesn't exist (dev, test).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bakom_pipeline') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON social_comments TO bakom_pipeline;
    GRANT USAGE, SELECT ON SEQUENCE social_comments_id_seq TO bakom_pipeline;
  END IF;
END $$;

-- Collector settings (comments.DEFAULTS mirrors them). Off until the budget is approved: switch on with
-- UPDATE settings SET value = jsonb_set(value, '{enabled}', 'true'), version = version + 1 WHERE key = 'prs_comments';
-- per_issue / per_post: comments requested per issue and per post; per_account: cleaning cap used at score time;
-- max_usd_day: the collector stops before a run that would take the day's committed Apify spend past it.
INSERT INTO settings (key, value) VALUES
  ('prs_comments', '{"enabled": false, "per_issue": 200, "per_post": 20, "per_account": 3, "max_usd_day": 8,
    "platforms": ["tiktok", "youtube", "threads", "x", "instagram"]}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO settings_history (key, version, value)
SELECT key, version, value FROM settings WHERE key = 'prs_comments'
ON CONFLICT (key, version) DO NOTHING;

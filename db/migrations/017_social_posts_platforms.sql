-- The Apify connector also reads X, Facebook (public Pages), YouTube and Threads (pipeline/bakom_pipeline/apify.py).
-- Same table and privacy rules as 016; only the platform values widen.
ALTER TABLE social_posts DROP CONSTRAINT social_posts_platform_check;
ALTER TABLE social_posts ADD CONSTRAINT social_posts_platform_check
  CHECK (platform IN ('tiktok', 'instagram', 'x', 'facebook', 'youtube', 'threads'));

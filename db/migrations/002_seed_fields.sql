-- Fields the real 20 Oct 2026 seed carries that 001 could not hold without losing rows.
-- `scope` = which product/topic a figure belongs to: 'umum' (Media Summary), 'mbg', 'karhutla', ...

-- Sentiment can be about an official, an institution, or neither (government overall), per scope.
ALTER TABLE official_sentiment DROP CONSTRAINT official_sentiment_pkey;
ALTER TABLE official_sentiment ADD COLUMN id bigserial PRIMARY KEY;
ALTER TABLE official_sentiment ALTER COLUMN official_slug DROP NOT NULL;
ALTER TABLE official_sentiment
  ADD COLUMN institution_abbr text REFERENCES institutions(abbr) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD COLUMN scope text NOT NULL DEFAULT 'umum',
  ADD COLUMN net_comments_like_weighted numeric(6,1),
  ADD CONSTRAINT official_sentiment_uniq UNIQUE NULLS NOT DISTINCT (edition_date, scope, official_slug, institution_abbr);

-- The same outlet is ranked separately per scope.
ALTER TABLE outlet_stats ADD COLUMN scope text NOT NULL DEFAULT 'umum';
ALTER TABLE outlet_stats DROP CONSTRAINT outlet_stats_pkey;
ALTER TABLE outlet_stats ADD PRIMARY KEY (edition_date, scope, outlet);
ALTER TABLE outlet_stats ADD COLUMN volume_rank integer, ADD COLUMN note text;

ALTER TABLE clusters
  ADD COLUMN scope text NOT NULL DEFAULT 'umum',
  ADD COLUMN issue_key text REFERENCES issues(key) ON DELETE SET NULL,
  ADD COLUMN "window" text;

-- Recommendations come in printed blocks per product; sort_order = printed order inside the block.
ALTER TABLE recommendations
  ADD COLUMN product text,          -- daily | media_summary | topic | statement_map
  ADD COLUMN kind text,             -- arahan_ringkas | arahan_isu | usulan_agenda | rekomendasi_klaster | ...
  ADD COLUMN priority_label text,   -- as printed (Tinggi / Sedang / Rendah)
  ADD COLUMN goal text,
  ADD COLUMN channel text,
  ADD COLUMN risk text,
  ADD COLUMN cluster_key text;

-- Speakers without an official profile (units, spokespeople) keep their printed name/position.
ALTER TABLE statements
  ADD COLUMN speaker_name text,
  ADD COLUMN speaker_position text,
  ADD COLUMN subtopic text,
  ADD COLUMN period_tag text,
  ADD COLUMN response_label text,
  ADD COLUMN urls text[] NOT NULL DEFAULT '{}';

ALTER TABLE editions ADD COLUMN cover_sentence text, ADD COLUMN status_note text;

ALTER TABLE programs ADD COLUMN issue_key text REFERENCES issues(key) ON DELETE SET NULL;
ALTER TABLE program_snapshots
  ADD COLUMN social_note text,
  ADD COLUMN news_sentiment jsonb;  -- {positive_pct, neutral_pct, negative_pct, score, window}

ALTER TABLE articles ADD COLUMN cluster_key text;

ALTER TABLE briefs ADD COLUMN classification text, ADD COLUMN topic_key text, ADD COLUMN as_of timestamptz;

CREATE TABLE series_meta (
  series_key  text PRIMARY KEY,
  label       text,
  unit        text,
  note        text,
  provenance  jsonb
);

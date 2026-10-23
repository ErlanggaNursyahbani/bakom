-- K/L relations from a curated edition's actor network (first source: Daily Brief 19 Okt analysis pack, Peta
-- Pernyataan karhutla). One row = one edge from an institution to a topic or to another institution.
--   target_kind 'topik':    target = topic label as printed; weight = share of the institution's coverage on that
--                           topic, in % (0–100).
--   target_kind 'instansi': target = institutions.abbr; weight = number of articles naming both.
-- is_new marks a topic the source flags as new that day. Used by the Issue & Actor SNA.
CREATE TABLE kl_topic_edges (
  edition_date date    NOT NULL REFERENCES editions (date) ON DELETE CASCADE,
  scope        text    NOT NULL DEFAULT 'umum',
  source_abbr  text    NOT NULL REFERENCES institutions (abbr),
  target_kind  text    NOT NULL CHECK (target_kind IN ('topik', 'instansi')),
  target       text    NOT NULL CHECK (length(target) BETWEEN 1 AND 200),
  weight       numeric NOT NULL CHECK (weight >= 0),
  is_new       boolean NOT NULL DEFAULT false,
  provenance   jsonb,
  PRIMARY KEY (edition_date, scope, source_abbr, target_kind, target)
);

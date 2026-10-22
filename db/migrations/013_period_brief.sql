-- Period reports ("Laporan 7 hari · 16–22 Okt 2026"): a brief over a span of edition days. The span and its
-- data coverage live in briefs.provenance ({"period": {"from", "to", "preset"?}, "coverage": {"available", "total"}}).
ALTER TABLE briefs DROP CONSTRAINT briefs_kind_check;
ALTER TABLE briefs ADD CONSTRAINT briefs_kind_check
  CHECK (kind IN ('daily', 'media_summary', 'topic', 'statement_map', 'period'));

-- Organisasi Deputi I (module 8, COMINT v4.3-v4.5): the five units under Deputi I · Head of Strategy and the
-- assignment & follow-up matrix. Actions are derived per edition in code (web/src/lib/org/rules.ts); a row is
-- stored here once someone assigns it (Tugaskan) or changes its status, so derived rows need no write on read.
-- Unit texts (scope, deliverables, horizon) are reference copy in web/src/lib/org/units.ts.

CREATE TABLE org_units (
  key     text PRIMARY KEY,
  no      int  NOT NULL UNIQUE,
  name    text NOT NULL,
  cluster text NOT NULL CHECK (cluster IN ('strategi', 'sistem'))
);

INSERT INTO org_units (key, no, name, cluster) VALUES
  ('perencanaan', 1, 'Strategy & Planning Lead', 'strategi'),
  ('narasi', 2, 'Narrative & Messaging Architect', 'strategi'),
  ('insight', 3, 'Insights, Research & Intelligence Lead', 'sistem'),
  ('integrasi', 4, 'Integration & Coordination Manager', 'sistem'),
  ('evaluasi', 5, 'Measurement & Evaluation Lead', 'sistem');

CREATE TABLE org_actions (
  id            bigserial PRIMARY KEY,
  edition_date  date NOT NULL REFERENCES editions(date) ON DELETE CASCADE,
  -- arahan = Daily Brief Arahan · isu = Isu kritis recommendation (only via Tugaskan) · kl = statements
  -- perlu diselaraskan / menekan · program = Siaga/Krisis program · laporan = report output
  source        text NOT NULL CHECK (source IN ('arahan', 'isu', 'kl', 'program', 'laporan')),
  source_ref    text NOT NULL CHECK (length(source_ref) BETWEEN 1 AND 120),
  what          text NOT NULL CHECK (length(what) BETWEEN 1 AND 1000),
  informed      text CHECK (length(informed) <= 300),
  when_text     text CHECK (length(when_text) <= 120),
  isu           text CHECK (length(isu) <= 160),
  -- internal urgency: drives the deadline and the order, never shown as a P-label (v4.4)
  priority      text NOT NULL CHECK (priority IN ('P1', 'P2', 'P3')),
  pic_unit      text NOT NULL REFERENCES org_units(key),
  support_units text[] NOT NULL DEFAULT '{}'
                CHECK (support_units <@ ARRAY['perencanaan', 'narasi', 'insight', 'integrasi', 'evaluasi']
                       AND cardinality(support_units) <= 2 AND NOT (pic_unit = ANY (support_units))),
  due_at        timestamptz NOT NULL,
  status        text NOT NULL DEFAULT 'baru' CHECK (status IN ('baru', 'dikerjakan', 'selesai')),
  -- true = PIC/Pendukung are the automatic suggestion; false = set by Tugaskan
  auto          boolean NOT NULL DEFAULT true,
  assigned_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  assigned_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (edition_date, source, source_ref)
);

CREATE TABLE org_action_status_history (
  id          bigserial PRIMARY KEY,
  action_id   bigint NOT NULL REFERENCES org_actions(id) ON DELETE CASCADE,
  from_status text CHECK (from_status IN ('baru', 'dikerjakan', 'selesai')),
  to_status   text NOT NULL CHECK (to_status IN ('baru', 'dikerjakan', 'selesai')),
  actor_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX org_action_status_history_action_idx ON org_action_status_history (action_id, created_at);

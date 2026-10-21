-- Bakom COMINT — initial schema (full product).
-- Conventions:
--   * All timestamps are timestamptz stored in UTC; display converts to Asia/Jakarta (WIB).
--   * Edition-scoped tables carry edition_date (date, WIB calendar day) -> editions(date).
--   * Enum-like columns are text + CHECK (lowercase snake_case values) so they are easy to extend.
--   * `provenance jsonb` holds where a record came from, e.g. {"pdf": "...", "page": 3}.

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;

-- ---------------------------------------------------------------------------
-- Auth, sessions, audit, settings
-- ---------------------------------------------------------------------------

CREATE TABLE users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               citext NOT NULL UNIQUE,
  name                text NOT NULL DEFAULT '',
  role                text NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  password_hash       text NOT NULL,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  -- AES-256-GCM ciphertext ("v1:<iv>:<tag>:<ct>", base64) using TOTP_ENC_KEY. Never plaintext.
  totp_secret         text,
  totp_last_step      bigint,            -- last accepted TOTP time step (replay protection)
  mfa_enabled         boolean NOT NULL DEFAULT false,
  active              boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  last_login_at       timestamptz
);

CREATE TABLE sessions (
  token_hash    text PRIMARY KEY,        -- HMAC-SHA256(SESSION_SECRET, token), hex
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mfa_verified  boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,    -- absolute expiry (created_at + 12h)
  ip            text,
  user_agent    text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- Login throttling (per email and per IP). Old rows can be pruned freely.
CREATE TABLE login_attempts (
  id       bigserial PRIMARY KEY,
  key      text NOT NULL,                -- 'email:<email>' | 'ip:<ip>'
  ts       timestamptz NOT NULL DEFAULT now(),
  success  boolean NOT NULL DEFAULT false
);
CREATE INDEX login_attempts_key_ts_idx ON login_attempts (key, ts DESC);

-- Append-only, hash-chained audit log. UPDATE/DELETE are blocked by trigger.
CREATE TABLE audit_log (
  id           bigserial PRIMARY KEY,
  ts           timestamptz NOT NULL,
  actor_id     uuid REFERENCES users(id) ON DELETE RESTRICT,
  action       text NOT NULL,
  target_type  text,
  target_id    text,
  meta         jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip           text,
  prev_hash    text NOT NULL,
  hash         text NOT NULL UNIQUE
);
CREATE INDEX audit_log_ts_idx ON audit_log (ts DESC);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_id, ts DESC);
CREATE INDEX audit_log_action_idx ON audit_log (action, ts DESC);
CREATE INDEX audit_log_target_idx ON audit_log (target_type, target_id);

CREATE FUNCTION audit_log_block_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only (% blocked)', TG_OP;
END;
$$;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_block_mutation();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_block_mutation();

CREATE TABLE settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  version     integer NOT NULL DEFAULT 1,
  updated_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Every settings version ever written (thresholds are versioned).
CREATE TABLE settings_history (
  key         text NOT NULL,
  version     integer NOT NULL,
  value       jsonb NOT NULL,
  updated_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, version)
);

-- ---------------------------------------------------------------------------
-- Editions & issues
-- ---------------------------------------------------------------------------

CREATE TABLE editions (
  date          date PRIMARY KEY,         -- WIB calendar day of the edition
  as_of         timestamptz,              -- data cut-off
  "window"      text,                     -- human description of the monitoring window
  headline      text,
  summary       text,
  status_level  text CHECK (status_level IN ('waspada', 'siaga', 'krisis')),
  findings      jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{title, body}]
  provenance    jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE issues (
  key             text PRIMARY KEY,
  name            text NOT NULL,
  short_name      text,
  kind            text NOT NULL DEFAULT 'issue' CHECK (kind IN ('issue', 'program', 'challenge')),
  responsible_kl  text[] NOT NULL DEFAULT '{}',
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issues_name_trgm ON issues USING gin (name gin_trgm_ops);

CREATE TABLE issue_snapshots (
  edition_date  date NOT NULL REFERENCES editions(date) ON DELETE CASCADE,
  issue_key     text NOT NULL REFERENCES issues(key) ON DELETE CASCADE,
  vm            numeric(5,1),
  vm_prev       numeric(5,1),
  tier          text CHECK (tier IN ('grey', 'gold', 'red')),
  level         text CHECK (level IN ('waspada', 'siaga', 'krisis')),
  kontra_pct    numeric(5,1),
  pro_pct       numeric(5,1),
  online_share  numeric(5,1),
  social_share  numeric(5,1),
  trigger       text,
  summary       text,
  analysis      jsonb NOT NULL DEFAULT '[]'::jsonb,
  dos           jsonb NOT NULL DEFAULT '[]'::jsonb,
  donts         jsonb NOT NULL DEFAULT '[]'::jsonb,
  rank          integer,
  provenance    jsonb,
  PRIMARY KEY (edition_date, issue_key)
);
CREATE INDEX issue_snapshots_issue_idx ON issue_snapshots (issue_key, edition_date DESC);
CREATE INDEX issue_snapshots_rank_idx ON issue_snapshots (edition_date, rank);

CREATE TABLE recommendations (
  id            bigserial PRIMARY KEY,
  edition_date  date NOT NULL REFERENCES editions(date) ON DELETE CASCADE,
  issue_key     text REFERENCES issues(key) ON DELETE SET NULL,
  priority      text NOT NULL CHECK (priority IN ('P1', 'P2', 'P3')),
  timing        text,
  action        text NOT NULL,
  actors        text[] NOT NULL DEFAULT '{}',
  kpi           text,
  sort_order    integer NOT NULL DEFAULT 0,
  provenance    jsonb
);
CREATE INDEX recommendations_edition_idx ON recommendations (edition_date, priority, sort_order);

-- ---------------------------------------------------------------------------
-- Tokoh & K/L
-- ---------------------------------------------------------------------------

CREATE TABLE institutions (
  abbr  text PRIMARY KEY,
  name  text NOT NULL,
  type  text                             -- kementerian | lembaga | pemda | lainnya ...
);

CREATE TABLE officials (
  slug              text PRIMARY KEY,
  name              text NOT NULL,
  position          text,
  institution_abbr  text REFERENCES institutions(abbr) ON DELETE SET NULL,
  "group"           text
);
CREATE INDEX officials_institution_idx ON officials (institution_abbr);
CREATE INDEX officials_name_trgm ON officials USING gin (name gin_trgm_ops);

CREATE TABLE statements (
  id                bigserial PRIMARY KEY,
  edition_date      date NOT NULL REFERENCES editions(date) ON DELETE CASCADE,
  no                integer NOT NULL,
  date              date,
  official_slug     text REFERENCES officials(slug) ON DELETE SET NULL,
  institution_abbr  text REFERENCES institutions(abbr) ON DELETE SET NULL,
  cluster           text,
  summary           text NOT NULL,
  alignment         text NOT NULL DEFAULT 'netral'
                    CHECK (alignment IN ('sejalan', 'perlu_diselaraskan', 'menekan', 'netral')),
  is_new            boolean NOT NULL DEFAULT false,
  is_trigger        boolean NOT NULL DEFAULT false,
  response_net      numeric(6,1),
  outlets           text[] NOT NULL DEFAULT '{}',
  url               text,
  provenance        jsonb,
  UNIQUE (edition_date, no)
);
CREATE INDEX statements_official_idx ON statements (official_slug, date DESC);
CREATE INDEX statements_institution_idx ON statements (institution_abbr, date DESC);

CREATE TABLE official_sentiment (
  edition_date   date NOT NULL REFERENCES editions(date) ON DELETE CASCADE,
  official_slug  text NOT NULL REFERENCES officials(slug) ON DELETE CASCADE,
  net_news       numeric(6,1),
  net_comments   numeric(6,1),
  n              integer,
  note           text,
  provenance     jsonb,
  PRIMARY KEY (edition_date, official_slug)
);

-- ---------------------------------------------------------------------------
-- Media & bukti
-- ---------------------------------------------------------------------------

CREATE TABLE media_outlets (
  name  text PRIMARY KEY,
  type  text                              -- online | cetak | tv | radio | agregator ...
);

CREATE TABLE outlet_stats (
  edition_date  date NOT NULL REFERENCES editions(date) ON DELETE CASCADE,
  outlet        text NOT NULL REFERENCES media_outlets(name) ON DELETE CASCADE ON UPDATE CASCADE,
  articles      integer,
  score         numeric(6,1),
  provenance    jsonb,
  PRIMARY KEY (edition_date, outlet)
);

CREATE TABLE clusters (
  edition_date        date NOT NULL REFERENCES editions(date) ON DELETE CASCADE,
  key                 text NOT NULL,
  name                text NOT NULL,
  share_pct           numeric(5,1),
  score               numeric(6,1),
  positive_narrative  text,
  critical_narrative  text,
  provenance          jsonb,
  PRIMARY KEY (edition_date, key)
);

CREATE TABLE articles (
  id            bigserial PRIMARY KEY,
  url           text UNIQUE,              -- NULL allowed (seed articles without a link)
  title         text NOT NULL,
  outlet        text,                     -- media_outlets.name when known (not FK: pipeline may see new outlets first)
  published_at  timestamptz,
  snippet       text,
  lang          text DEFAULT 'id',
  is_key        boolean NOT NULL DEFAULT false,
  bullets       jsonb NOT NULL DEFAULT '[]'::jsonb,
  category      text,
  sentiment     text CHECK (sentiment IN ('positif', 'netral', 'negatif')),
  stance        numeric(4,3),             -- -1..1 (kontra..pro)
  stance_conf   numeric(4,3),             -- 0..1
  topic_key     text,
  issue_key     text REFERENCES issues(key) ON DELETE SET NULL,
  source        text NOT NULL DEFAULT 'manual',   -- seed | pipeline:<connector> | manual
  raw_id        text,                     -- id in the source system (stable for idempotent upserts)
  provenance    jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, raw_id)
);
CREATE INDEX articles_published_idx ON articles (published_at DESC);
CREATE INDEX articles_issue_idx ON articles (issue_key, published_at DESC);
CREATE INDEX articles_outlet_idx ON articles (outlet, published_at DESC);
CREATE INDEX articles_key_idx ON articles (is_key) WHERE is_key;
CREATE INDEX articles_title_trgm ON articles USING gin (title gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Programs
-- ---------------------------------------------------------------------------

CREATE TABLE programs (
  key   text PRIMARY KEY,
  name  text NOT NULL
);

CREATE TABLE program_snapshots (
  edition_date            date NOT NULL REFERENCES editions(date) ON DELETE CASCADE,
  program_key             text NOT NULL REFERENCES programs(key) ON DELETE CASCADE,
  social_pro              numeric(5,1),
  social_kontra           numeric(5,1),
  news_verdict            text,
  subtopics               jsonb NOT NULL DEFAULT '[]'::jsonb,
  top_comment_paraphrase  text,           -- paraphrase only; never a private citizen's words/handle
  vm                      numeric(5,1),
  level                   text CHECK (level IN ('waspada', 'siaga', 'krisis')),
  provenance              jsonb,
  PRIMARY KEY (edition_date, program_key)
);

-- ---------------------------------------------------------------------------
-- Time series (daily/hourly trends). series_key convention: '<domain>:<id>:<metric>',
-- e.g. 'issue:mbg:vm', 'issue:mbg:kontra_pct', 'global:mentions'.
-- ---------------------------------------------------------------------------

CREATE TABLE series (
  series_key  text NOT NULL,
  ts          timestamptz NOT NULL,
  value       double precision,
  PRIMARY KEY (series_key, ts)
);

-- ---------------------------------------------------------------------------
-- Briefs (Laporan): draft -> in_review -> published (locked, versioned)
-- ---------------------------------------------------------------------------

CREATE TABLE briefs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_date       date REFERENCES editions(date) ON DELETE SET NULL,
  kind               text NOT NULL CHECK (kind IN ('daily', 'media_summary', 'topic', 'statement_map')),
  title              text NOT NULL,
  status             text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'published')),
  current_version    integer NOT NULL DEFAULT 1,
  published_version  integer,
  created_by         uuid REFERENCES users(id) ON DELETE SET NULL,
  submitted_by       uuid REFERENCES users(id) ON DELETE SET NULL,
  submitted_at       timestamptz,
  approved_by        uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at        timestamptz,
  published_at       timestamptz,
  provenance         jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (edition_date, kind, title)
);
CREATE INDEX briefs_status_idx ON briefs (status, updated_at DESC);
CREATE INDEX briefs_edition_idx ON briefs (edition_date DESC);

-- content shape: {"sections": [{"key", "heading", "body_md"}]}
CREATE TABLE brief_versions (
  brief_id     uuid NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
  version      integer NOT NULL,
  content      jsonb NOT NULL,
  author_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  change_note  text,
  PRIMARY KEY (brief_id, version)
);

-- Approval chain (4-eyes): one row per decision.
CREATE TABLE brief_approvals (
  id          bigserial PRIMARY KEY,
  brief_id    uuid NOT NULL REFERENCES briefs(id) ON DELETE CASCADE,
  version     integer NOT NULL,
  actor_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  decision    text NOT NULL CHECK (decision IN ('submit', 'approve', 'reject', 'request_changes', 'publish')),
  comment     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX brief_approvals_brief_idx ON brief_approvals (brief_id, created_at);

-- ---------------------------------------------------------------------------
-- Pipeline health
-- ---------------------------------------------------------------------------

CREATE TABLE pipeline_runs (
  id           bigserial PRIMARY KEY,
  flow         text NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  status       text NOT NULL DEFAULT 'running' CHECK (status IN ('ok', 'failed', 'running')),
  rows_in      integer,
  rows_out     integer,
  error        text,
  meta         jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX pipeline_runs_flow_idx ON pipeline_runs (flow, started_at DESC);
CREATE INDEX pipeline_runs_started_idx ON pipeline_runs (started_at DESC);

CREATE TABLE source_status (
  source         text PRIMARY KEY,
  last_ok_at     timestamptz,
  last_error_at  timestamptz,
  last_error     text,
  items_24h      integer NOT NULL DEFAULT 0,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Default settings (version 1). Code in web/src/lib/settings.ts mirrors these defaults.
-- ---------------------------------------------------------------------------

INSERT INTO settings (key, value) VALUES
  ('viral_meter', '{"tierGoldMin": 55, "tierRedMin": 72, "siagaVmHigh": 72, "siagaKontraHigh": 60, "siagaVmMid": 60, "siagaKontraMid": 50}'::jsonb),
  ('four_eyes',   '{"enabled": false}'::jsonb);
INSERT INTO settings_history (key, version, value)
  SELECT key, version, value FROM settings;

-- Five account tiers (COMINT v4.5 Admin): super_admin, admin, analyst, operator, viewer.
-- Capabilities per tier live in code (web/src/lib/auth/capabilities.ts), not in the DB.
-- Mapping of existing accounts:
--   admin  -> super_admin for admin@test.com (demo) and the oldest active admin (the first admin that
--             `npm run db:seed` creates from BAKOM_ADMIN_EMAIL), admin for every other admin;
--   user   -> viewer.
-- Every changed account gets a `user.role_change` entry in the audit hash chain (actor = system), hashed
-- exactly like lib/audit-core.ts computeAuditHash so verifyAuditChain() stays green.

CREATE TEMP TABLE role_change ON COMMIT DROP AS
SELECT u.id, u.email::text AS email, u.role AS from_role,
       CASE
         WHEN u.role = 'admin' AND (u.email = 'admin@test.com' OR u.id = (
           SELECT a.id FROM users a WHERE a.role = 'admin' AND a.active ORDER BY a.created_at, a.id LIMIT 1))
           THEN 'super_admin'
         WHEN u.role = 'admin' THEN 'admin'
         ELSE 'viewer'
       END AS to_role,
       u.created_at
FROM users u;

ALTER TABLE users DROP CONSTRAINT users_role_check;
UPDATE users u SET role = c.to_role, updated_at = now() FROM role_change c WHERE c.id = u.id AND c.to_role <> u.role;
ALTER TABLE users ALTER COLUMN role SET DEFAULT 'viewer';
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('super_admin', 'admin', 'analyst', 'operator', 'viewer'));

-- "Ingat saya": a remembered session gets the long absolute lifetime (idle timeout still applies).
ALTER TABLE sessions ADD COLUMN remember boolean NOT NULL DEFAULT false;

DO $$
DECLARE
  r record;
  prev text;
  at timestamptz;
  meta text;
  payload text;
  h text;
BEGIN
  PERFORM pg_advisory_xact_lock(4206942); -- same key as appendAuditInTx
  SELECT hash INTO prev FROM audit_log ORDER BY id DESC LIMIT 1;
  prev := coalesce(prev, repeat('0', 64));
  FOR r IN SELECT * FROM role_change WHERE from_role <> to_role ORDER BY created_at, id LOOP
    at := date_trunc('milliseconds', clock_timestamp());
    -- canonicalJson: sorted keys, no spaces.
    meta := '{"email":' || to_json(r.email)::text || ',"from":' || to_json(r.from_role)::text
         || ',"to":' || to_json(r.to_role)::text || ',"via":"migrasi 018_roles"}';
    payload := '[' || to_json(prev)::text
            || ',' || to_json(to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))::text
            || ',null,"user.role_change","user",' || to_json(r.id::text)::text || ',' || meta || ',null]';
    h := encode(sha256(convert_to(payload, 'UTF8')), 'hex');
    INSERT INTO audit_log (ts, actor_id, action, target_type, target_id, meta, ip, prev_hash, hash)
    VALUES (at, NULL, 'user.role_change', 'user', r.id::text, meta::jsonb, NULL, prev, h);
    prev := h;
  END LOOP;
END;
$$;

-- "sistem" notifications (pipeline failures, admins only; 014_notifications) go to the tiers that open
-- /admin/kesehatan: Super Admin and Admin. Same signature, so existing grants and callers stay.
CREATE OR REPLACE FUNCTION notify_users(p_type text, p_title text, p_body text, p_context text, p_link text, p_meta jsonb,
                                        p_dedupe text, p_admins_only boolean, p_at timestamptz DEFAULT now())
RETURNS void LANGUAGE sql SET search_path = public, pg_temp AS $$
  INSERT INTO notifications (user_id, type, title, body, context, link, meta, dedupe_key, created_at)
  SELECT u.id, p_type, p_title, p_body, p_context, p_link, p_meta, p_dedupe, p_at
  FROM users u
  WHERE u.active AND (NOT p_admins_only OR u.role IN ('super_admin', 'admin'))
  ON CONFLICT (user_id, dedupe_key) DO NOTHING;
$$;

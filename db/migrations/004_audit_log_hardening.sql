-- Audit-log tamper resistance (docs/KNOWN-ISSUES.md; checklist 4.16, 4.36).
-- Role split: migrations run as the schema owner (bakom_owner in production); the app runs as bakom_app
-- (deploy/postgres/init/10-roles.sh). Only the table owner can ALTER/DROP the table or disable its triggers.

-- 1. The append-only triggers fire even with session_replication_role = replica.
ALTER TABLE audit_log ENABLE ALWAYS TRIGGER audit_log_no_update;
ALTER TABLE audit_log ENABLE ALWAYS TRIGGER audit_log_no_truncate;

-- 2. A new row must link to the current head of the chain, so an out-of-band INSERT cannot fork or
--    rewind it. Writers serialise on an advisory lock (lib/audit-core.ts appendAudit), so "head" is stable.
CREATE FUNCTION audit_log_check_link() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  head text;
BEGIN
  SELECT hash INTO head FROM audit_log ORDER BY id DESC LIMIT 1;
  IF NEW.prev_hash IS DISTINCT FROM coalesce(head, repeat('0', 64)) THEN
    RAISE EXCEPTION 'audit_log: prev_hash does not match the chain head';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER audit_log_link BEFORE INSERT ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_check_link();
ALTER TABLE audit_log ENABLE ALWAYS TRIGGER audit_log_link;

-- 3. The runtime role may only read and append. (The default privileges in 10-roles.sh grant it full DML on
--    every table; take UPDATE/DELETE/TRUNCATE back here.) No-op where the role does not exist (dev, test).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bakom_app') THEN
    REVOKE ALL ON audit_log FROM bakom_app;
    GRANT SELECT, INSERT ON audit_log TO bakom_app;
    REVOKE ALL ON schema_migrations FROM bakom_app;
    GRANT SELECT ON schema_migrations TO bakom_app;
  END IF;
END;
$$;

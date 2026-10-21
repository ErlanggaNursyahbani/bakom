#!/bin/sh
# Runs once, on an empty data volume (postgres image /docker-entrypoint-initdb.d).
# Least-privilege roles:
#   bakom_owner   owns database `bakom` + every table; used ONLY by migrations/seed (`migrate` service)
#   bakom_app     web + pipeline runtime: DML only. Cannot ALTER/DROP, so it cannot disable the
#                 append-only audit_log triggers (only the table owner could).
#   bakom_backup  pg_dump only (pg_read_all_data)
#   prefect       owns database `prefect` (self-hosted Prefect server metadata)
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v owner_pw="$BAKOM_OWNER_DB_PASSWORD" \
  -v app_pw="$BAKOM_APP_DB_PASSWORD" \
  -v backup_pw="$BAKOM_BACKUP_DB_PASSWORD" \
  -v prefect_pw="$PREFECT_DB_PASSWORD" <<'SQL'
CREATE ROLE bakom_owner  LOGIN PASSWORD :'owner_pw';
CREATE ROLE bakom_app    LOGIN PASSWORD :'app_pw';
CREATE ROLE bakom_backup LOGIN PASSWORD :'backup_pw' IN ROLE pg_read_all_data;
CREATE ROLE prefect      LOGIN PASSWORD :'prefect_pw';

CREATE DATABASE bakom   OWNER bakom_owner;
CREATE DATABASE prefect OWNER prefect;
REVOKE ALL ON DATABASE bakom   FROM PUBLIC;
REVOKE ALL ON DATABASE prefect FROM PUBLIC;
GRANT CONNECT ON DATABASE bakom TO bakom_app, bakom_backup;
GRANT TEMPORARY ON DATABASE bakom TO bakom_app;

\connect bakom
-- Everything migrations create (as bakom_owner) is usable, not alterable, by the runtime role.
ALTER DEFAULT PRIVILEGES FOR ROLE bakom_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO bakom_app;
ALTER DEFAULT PRIVILEGES FOR ROLE bakom_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO bakom_app;
SQL

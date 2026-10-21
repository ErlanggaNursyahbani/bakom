#!/bin/sh
# Restore one encrypted dump into a NEW database and sanity-check it (restore drill / disaster recovery).
#   restore.sh <s3-key> <target-db>
# Needs: PG* env for a role that may CREATE DATABASE (postgres superuser), S3 READ credentials and the
# age identity mounted at $AGE_IDENTITY (default /run/age.key). Neither read key nor age identity is
# stored on the server: pass them only for the drill (see deploy/README.md §Backups).
set -eu

key=${1:?usage: restore.sh <s3-key> <target-db>}
target=${2:?usage: restore.sh <s3-key> <target-db>}
: "${BACKUP_S3_BUCKET:?}"
case "$target" in *[!a-z0-9_]*) echo "target db: use a-z, 0-9 and _ only" >&2; exit 2 ;; esac
[ "$target" != "bakom" ] || { echo "refusing to restore over the live database 'bakom'" >&2; exit 2; }

dump=/scratch/restore-$$.dump
trap 'rm -f "$dump" "$dump.age"' EXIT

aws s3 cp "s3://$BACKUP_S3_BUCKET/$key" "$dump.age" --no-progress
age -d -i "${AGE_IDENTITY:-/run/age.key}" -o "$dump" "$dump.age"
rm -f "$dump.age"

createdb "$target"
pg_restore --no-owner --role=bakom_owner --exit-on-error --dbname="$target" "$dump"

psql -v ON_ERROR_STOP=1 --dbname="$target" <<'SQL'
\echo '--- row counts'
select (select count(*) from users)     as users,
       (select count(*) from editions)  as editions,
       (select max(date) from editions) as latest_edition,
       (select count(*) from audit_log) as audit_rows,
       (select max(ts) from audit_log)  as latest_audit;
\echo '--- audit chain links (must be 0; full hash re-verification: /admin/kesehatan after switching over)'
select count(*) as audit_chain_breaks
from (select prev_hash, lag(hash) over (order by id) as prev from audit_log) t
where prev_hash <> coalesce(prev, repeat('0', 64));
SQL
echo "restore: ok -> database '$target'"

#!/bin/sh
# Encrypted Postgres backup to an S3-compatible bucket (runs in the `backup` service).
#   backup.sh once      one backup now (run it before every deploy)
#   backup.sh schedule  daily at $BACKUP_AT (HH:MM, container TZ = Asia/Jakarta), forever
# The dump is validated (pg_restore --list) before upload, so a truncated dump never reaches the bucket.
# Retention is enforced by the bucket (Object Lock default retention + lifecycle expiry), not here:
# this container's S3 key should be PutObject-only, so a compromised host cannot delete backups.
set -eu

: "${PGHOST:?}" "${PGDATABASE:?}" "${PGUSER:?}" "${PGPASSWORD:?}"
: "${BACKUP_AGE_RECIPIENT:?}" "${BACKUP_S3_BUCKET:?}"
PREFIX="${BACKUP_S3_PREFIX:-postgres}"
SCRATCH=/scratch

# Called from `if`, where `set -e` is suspended: every step returns explicitly on failure.
backup_once() {
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  dump="$SCRATCH/$PGDATABASE-$stamp.dump"
  key="$PREFIX/$PGDATABASE/$(date -u +%Y/%m)/$PGDATABASE-$stamp.dump.age"
  echo "backup: dumping $PGDATABASE"
  pg_dump --format=custom --no-password --file="$dump" || { rm -f "$dump"; return 1; }
  pg_restore --list "$dump" > /dev/null || { rm -f "$dump"; return 1; }
  age -r "$BACKUP_AGE_RECIPIENT" -o "$dump.age" "$dump" || { rm -f "$dump" "$dump.age"; return 1; }
  rm -f "$dump"
  echo "backup: uploading s3://$BACKUP_S3_BUCKET/$key ($(du -h "$dump.age" | cut -f1))"
  aws s3 cp "$dump.age" "s3://$BACKUP_S3_BUCKET/$key" --no-progress || { rm -f "$dump.age"; return 1; }
  rm -f "$dump.age"
  echo "backup: ok $key"
}

run() {
  if backup_once; then
    rm -f /tmp/backup_failed
  else
    touch /tmp/backup_failed # container turns unhealthy until the next good run
    echo "backup: FAILED" >&2
    return 1
  fi
}

case "${1:-once}" in
  once) run ;;
  schedule)
    at="${BACKUP_AT:-01:30}"
    echo "backup: daily at $at $(date +%Z)"
    last=""
    while :; do
      today=$(date +%F)
      if [ "$(date +%H:%M)" = "$at" ] && [ "$last" != "$today" ]; then
        run || true
        last=$today
      fi
      sleep 20
    done
    ;;
  *) echo "usage: backup.sh once|schedule" >&2; exit 2 ;;
esac

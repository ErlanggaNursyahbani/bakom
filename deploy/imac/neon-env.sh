#!/usr/bin/env bash
# Run a command with DATABASE_URL = the Neon production database, read from the Keychain item bakom-neon-url
# (never from a file). Used by the launchd jobs: neon-env.sh pipeline/run-with-keys.sh run
set -euo pipefail
DATABASE_URL="$(security find-generic-password -s bakom-neon-url -a bakom -w 2>/dev/null)" || {
  echo "Keychain bakom-neon-url tidak ada; lihat deploy/imac/README.md" >&2
  exit 3
}
export DATABASE_URL
exec "$@"

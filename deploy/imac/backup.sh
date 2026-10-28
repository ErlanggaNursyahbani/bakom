#!/usr/bin/env bash
# Daily logical backup of the production DB (the free Supabase plan has none). Run through neon-env.sh so DATABASE_URL
# comes from the Keychain. Needs pg_dump: brew install libpq. Keeps the 7 newest dumps in ~/bakom-backups.
set -euo pipefail
export PATH="/usr/local/opt/libpq/bin:/opt/homebrew/opt/libpq/bin:$PATH"
command -v pg_dump >/dev/null || { echo "pg_dump tidak ada: brew install libpq" >&2; exit 4; }
dir="$HOME/bakom-backups"; mkdir -p "$dir"
out="$dir/bakom-$(date +%Y%m%d).dump"
pg_dump --no-owner --no-privileges -Fc "$DATABASE_URL" -f "$out.tmp" && mv "$out.tmp" "$out"
ls -1t "$dir"/bakom-*.dump | tail -n +8 | xargs -I{} rm -- {}
echo "backup ok: $out ($(du -h "$out" | cut -f1))"

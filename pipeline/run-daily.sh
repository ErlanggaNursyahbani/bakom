#!/usr/bin/env bash
# Daily report run (iMac launchd com.bakom.daily-report, 07.10 WIB): a capped Apify social pull (a failed platform
# is logged and skipped), the PRS comment pull (off by default), then close today's edition, discover new issues,
# label what is left, rescore, and build the three PDFs (Daily Brief, Media Summary, Media Summary MBG/BGN), stored
# in generated_reports as published (auto-publish; Tarik on /laporan to pull one back). Narrative and issue discovery
# via the Claude Code CLI (`claude`, logged in on this Mac). com.bakom.deliver then DMs the PDFs to Erlangga on Lark.
# From freeze on, stops at the first failed step (exit code = that step's), except discover.
# Secrets come from the Keychain through run-with-keys.sh; DATABASE_URL from the caller's environment
# (deploy/imac/neon-env.sh on the iMac), else web/.env.local.
# Usage: pipeline/run-daily.sh [YYYY-MM-DD]   (default: today in WIB)
set -euo pipefail
cd "$(dirname "$0")"
DATE="${1:-$(TZ=Asia/Jakarta date +%F)}"
[[ "$DATE" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "tanggal tidak valid: $DATE" >&2; exit 2; }
export BAKOM_REPORTS_AUTO_PUBLISH=1

step() {
  echo "[$(TZ=Asia/Jakarta date '+%F %T') WIB] mulai: $*"
  # `|| return`: errexit is off inside a function called from `||` (the Apify loop), so fail explicitly.
  ./run-with-keys.sh "$@" || return $?
  echo "[$(TZ=Asia/Jakarta date '+%F %T') WIB] selesai: $*"
}

echo "=== laporan harian $DATE ==="
# Paid: max 100 items per platform, last 24 h; the connector caps each run with maxTotalChargeUsd.
for platform in tiktok instagram youtube threads x; do
  BAKOM_APIFY_ENABLED=1 step apify --platform "$platform" --max-items 100 --since 1d \
    || echo "[$(TZ=Asia/Jakarta date '+%F %T') WIB] GAGAL (dilewati): apify $platform"
done
# PRS comments on the top posts per issue (comments.py): a no-op that exits 0 while settings prs_comments.enabled is
# false; when on, paid and capped by max_usd_day. Never fatal: without comments PRS rests on posts and headlines.
BAKOM_APIFY_ENABLED=1 step comments || echo "[$(TZ=Asia/Jakarta date '+%F %T') WIB] GAGAL (dilewati): comments"
step freeze
# New issues from the last 48 h (one `claude -p` call), so the label and rescore below already see them. Not fatal:
# without it the edition is scored on yesterday's issue set.
step discover || echo "[$(TZ=Asia/Jakarta date '+%F %T') WIB] GAGAL (dilewati): discover"
step run --steps label
step rescore
for kind in daily media mbg; do
  step report --kind "$kind" --date "$DATE" --store
done
echo "=== selesai $DATE: 3 laporan terbit, dikirim ke DM Lark oleh com.bakom.deliver ==="

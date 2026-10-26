#!/usr/bin/env bash
# Import the secrets packed by export-secrets.sh (run on the other Mac) into THIS Mac's Keychain (account 'bakom').
# Usage: bash ~/bakom/deploy/imac/import-secrets.sh ~/Desktop/bakom-secrets.enc
# The passphrase is typed (hidden). No value is printed or logged. Existing Keychain items are left untouched
# unless you pass --overwrite. The encrypted file is NOT deleted: remove it yourself after the check below.
set -euo pipefail
FILE="${1:-}"; OVERWRITE=0; [ "${2:-}" = "--overwrite" ] && OVERWRITE=1
[ -f "$FILE" ] || { echo "Pakai: bash import-secrets.sh <file bakom-secrets.enc> [--overwrite]" >&2; exit 2; }
[ "$(uname -s)" = Darwin ] || { echo "Hanya macOS." >&2; exit 1; }
read -rsp "Passphrase: " PP; echo
PLAIN="$(BAKOM_PP="$PP" openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BAKOM_PP -in "$FILE")" \
  || { echo "Passphrase salah atau file rusak." >&2; exit 1; }
PP=""
n=0
while IFS= read -r line; do
  name="${line%%=*}"; b64="${line#*=}"
  case "$name" in bakom-typesafe|bakom-apify|bakom-citizen-hmac|bakom-neon-url) ;; *) continue ;; esac
  if [ "$OVERWRITE" = 0 ] && security find-generic-password -s "$name" -a bakom >/dev/null 2>&1; then
    echo "  lewati $name (sudah ada; pakai --overwrite untuk mengganti)"; continue
  fi
  value="$(printf '%s' "$b64" | base64 -D)"
  security add-generic-password -U -s "$name" -a bakom -w "$value"
  value=""; n=$((n+1)); echo "  disimpan $name"
done <<< "$PLAIN"
PLAIN=""
echo "$n item disimpan. Hapus file $FILE sekarang, lalu jalankan: bash ~/bakom/deploy/imac/install.sh"

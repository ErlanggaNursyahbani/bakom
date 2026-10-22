#!/usr/bin/env bash
# Run the pipeline CLI with secrets taken from the macOS Keychain (never from a file in the repo).
# Usage: pipeline/run-with-keys.sh realtime   (any bakom_pipeline sub-command and flags)
# Keychain items: bakom-typesafe (TYPESAFE_API_KEY), bakom-apify (APIFY_TOKEN). A missing item is skipped,
# so labelling falls back to the stub exactly as when the variable is unset.
set -euo pipefail
cd "$(dirname "$0")"
TYPESAFE_API_KEY="$(security find-generic-password -s bakom-typesafe -a bakom -w 2>/dev/null || true)"
APIFY_TOKEN="$(security find-generic-password -s bakom-apify -a bakom -w 2>/dev/null || true)"
export TYPESAFE_API_KEY APIFY_TOKEN
exec .venv/bin/python -m bakom_pipeline "$@"

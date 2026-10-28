#!/usr/bin/env bash
# Idempotent installer for the production daily runner on the iMac OLRANGE (see deploy/imac/README.md).
# Safe to re-run: checks prerequisites, clones/updates ~/bakom, builds pipeline/.venv, asks for missing Keychain
# secrets (never echoed), checks Claude Code + lark-cli, runs a read-only self-test report, then installs the
# launchd jobs (after a confirmation, because com.bakom.feed starts writing to Neon immediately).
# Written for macOS /bin/bash 3.2: no associative arrays, no `set -u` (empty arrays break it on 3.2).
#
# Usage: bash ~/bakom/deploy/imac/install.sh [--dry-run] [--yes]
#   --dry-run  print every action that would change something (clone, pull, venv, pip, Keychain, launchd)
#              instead of doing it; read-only checks still run.
#   --yes      load the launchd jobs without asking (only when the laptop has stopped writing to Neon).
set -o pipefail

REPO_SLUG="ErlanggaNursyahbani/bakom"
REPO="${BAKOM_DIR:-$HOME/bakom}"
LABELS="feed search daily-report deliver report-worker backup"
KEYCHAIN_ITEMS="bakom-neon-url bakom-typesafe bakom-apify bakom-citizen-hmac"
# Same PATH the plists give the jobs (feed, search, daily-report and report-worker put ~/.local/bin first for claude).
PLIST_PATH="$HOME/.local/bin:$HOME/.npm-global/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export PATH="$PLIST_PATH:$PATH"

DRY_RUN=0 ASSUME_YES=0 NO_UPDATE=0
ARGS=("$@")
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --yes) ASSUME_YES=1 ;;
    --no-update) NO_UPDATE=1 ;;  # internal: set when the script re-executes itself after a git pull
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "opsi tidak dikenal: $arg" >&2; exit 2 ;;
  esac
done

OKS=() TODOS=()
ok()   { OKS+=("$1"); echo "  OK    $1"; }
todo() { TODOS+=("$1"); echo "  TODO  $1"; }
warn() { echo "  PERINGATAN  $1"; }
head_() { echo; echo "== $1"; }
# Run a command that changes state, or only print it under --dry-run.
act() {
  if [ "$DRY_RUN" = 1 ]; then echo "  [dry-run] $*"; return 0; fi
  "$@"
}
is_tty() { [ -t 0 ] && [ -t 1 ]; }
with_timeout() { local secs="$1"; shift; perl -e 'alarm shift; exec @ARGV' "$secs" "$@"; }
in_plist_path() {
  case ":$PLIST_PATH:" in *":$1:"*) return 0 ;; esac
  return 1
}
# --dry-run never touches the Keychain or any credential helper: such checks are only printed.
has_key() { [ "$DRY_RUN" = 0 ] && security find-generic-password -s "$1" -a bakom >/dev/null 2>&1; }

[ "$DRY_RUN" = 1 ] && echo "MODE DRY-RUN: tidak ada yang diubah, langkah yang mengubah sistem hanya dicetak."

# ---------------------------------------------------------------------------------------------------------------
head_ "1. Prasyarat"
[ "$(uname -s)" = "Darwin" ] || { echo "Skrip ini hanya untuk macOS." >&2; exit 1; }
HARD_FAIL=0

if xcode-select -p >/dev/null 2>&1 && git --version >/dev/null 2>&1; then
  ok "git $(git --version | awk '{print $3}')"
else
  echo "  GAGAL git belum ada. Jalankan:  xcode-select --install   lalu ulangi perintah instalasi."
  HARD_FAIL=1
fi

PY=""
for cand in python3.12 python3.13 python3.14 python3; do
  p="$(command -v "$cand" 2>/dev/null)" || continue
  if "$p" -c 'import sys; sys.exit(sys.version_info < (3, 12))' 2>/dev/null; then PY="$p"; break; fi
done
if [ -n "$PY" ]; then
  ok "Python $("$PY" -c 'import platform; print(platform.python_version())') ($PY)"
else
  echo "  GAGAL Python 3.12+ belum ada. Jalankan:  brew install python@3.12   (Homebrew: https://brew.sh)"
  HARD_FAIL=1
fi

if command -v brew >/dev/null 2>&1; then ok "Homebrew ada (opsional)"
else echo "  info  Homebrew tidak ada (opsional; dipakai untuk memasang python/node/gh)"; fi

CHROME=0
if [ -d "/Applications/Google Chrome.app" ] || [ -d "$HOME/Applications/Google Chrome.app" ]; then
  ok "Google Chrome terpasang"; CHROME=1
else
  todo "Pasang Google Chrome di /Applications (https://www.google.com/chrome/); PDF laporan dirender dengan Chrome."
fi

tz="$(readlink /etc/localtime 2>/dev/null)"
case "$tz" in
  *Asia/Jakarta) ok "zona waktu sistem Asia/Jakarta" ;;
  *) todo "Zona waktu sistem bukan Asia/Jakarta (${tz##*zoneinfo/}); jadwal 07.10 WIB bergantung padanya: sudo systemsetup -settimezone Asia/Jakarta" ;;
esac

autologin="$(defaults read /Library/Preferences/com.apple.loginwindow autoLoginUser 2>/dev/null)"
if [ "$autologin" = "$(id -un)" ]; then ok "login otomatis untuk $(id -un)"
else todo "Aktifkan login otomatis untuk $(id -un): System Settings > Users & Groups > Automatically log in (LaunchAgent dan Keychain butuh sesi aktif)."; fi

if pmset -g 2>/dev/null | awk '$1=="sleep"{exit ($2==0)?0:1}'; then ok "iMac tidak tidur (pmset sleep 0)"
else todo "Cegah iMac tidur: sudo pmset -a sleep 0 disksleep 0 displaysleep 15 womp 1 autorestart 1"; fi

if [ "$HARD_FAIL" = 1 ]; then echo; echo "Lengkapi prasyarat di atas, lalu jalankan lagi perintah instalasi." >&2; exit 1; fi

# ---------------------------------------------------------------------------------------------------------------
head_ "2. Repo $REPO"
HAVE_REPO=0
if [ -d "$REPO/.git" ]; then
  HAVE_REPO=1
  if [ "$NO_UPDATE" = 1 ]; then
    ok "repo diperbarui ($(git -C "$REPO" rev-parse --short HEAD))"
  elif [ -n "$(git -C "$REPO" status --porcelain --untracked-files=no)" ]; then
    warn "ada perubahan lokal di $REPO; git pull dilewati (cek: git -C $REPO status)"
    todo "Bereskan perubahan lokal di $REPO (git -C $REPO stash atau checkout), lalu jalankan installer lagi."
  else
    before="$(git -C "$REPO" rev-parse HEAD)"
    if act git -C "$REPO" pull --ff-only --quiet; then
      after="$(git -C "$REPO" rev-parse HEAD)"
      ok "repo terbaru ($(git -C "$REPO" rev-parse --short HEAD))"
      if [ "$DRY_RUN" = 0 ] && [ "$before" != "$after" ]; then
        echo "  repo berubah: menjalankan ulang installer versi terbaru"
        exec bash "$REPO/deploy/imac/install.sh" --no-update "${ARGS[@]}"
      fi
    else
      todo "git pull gagal di $REPO; cek akses GitHub: gh auth status (lalu gh auth setup-git)."
    fi
  fi
elif [ -e "$REPO" ]; then
  echo "  GAGAL $REPO sudah ada tapi bukan repo git. Pindahkan/hapus folder itu, lalu ulangi." >&2; exit 1
else
  if ! command -v gh >/dev/null 2>&1; then
    echo "  GAGAL GitHub CLI (gh) belum ada; repo privat perlu login. Jalankan:  brew install gh && gh auth login" >&2; exit 1
  fi
  if [ "$DRY_RUN" = 1 ]; then echo "  [dry-run] gh auth status"
  elif ! gh auth status >/dev/null 2>&1; then
    echo "  GAGAL gh belum login. Jalankan:  gh auth login   (GitHub.com, HTTPS, login lewat browser), lalu ulangi." >&2; exit 1
  fi
  act gh repo clone "$REPO_SLUG" "$REPO" || { echo "  GAGAL clone $REPO_SLUG" >&2; exit 1; }
  [ "$DRY_RUN" = 0 ] && HAVE_REPO=1 && ok "repo di-clone ke $REPO"
fi
# Let plain `git pull` (https remote) authenticate through gh on later runs.
if [ "$DRY_RUN" = 1 ]; then echo "  [dry-run] gh auth setup-git (jika gh login)"
elif command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then gh auth setup-git; fi

# Plists/scripts: from the repo, or (dry-run without a clone) from the folder this script lives in.
SRC_DIR="$REPO/deploy/imac"
[ "$HAVE_REPO" = 1 ] || SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

# ---------------------------------------------------------------------------------------------------------------
head_ "3. Python venv (pipeline/.venv)"
VENV="$REPO/pipeline/.venv"
VENV_OK=0
if [ -x "$VENV/bin/python" ] && ! "$VENV/bin/python" -c 'import sys; sys.exit(sys.version_info < (3, 12))' 2>/dev/null; then
  warn "venv lama memakai Python < 3.12: dibuat ulang"
  act rm -rf "$VENV"
fi
[ -x "$VENV/bin/python" ] || act "$PY" -m venv "$VENV"
if act "$VENV/bin/pip" install --quiet --disable-pip-version-check -e "$REPO/pipeline"; then
  if [ "$DRY_RUN" = 1 ] || "$VENV/bin/python" -c 'import bakom_pipeline' 2>/dev/null; then
    VENV_OK=1; [ "$DRY_RUN" = 1 ] || ok "venv siap ($("$VENV/bin/python" --version))"
  fi
fi
[ "$VENV_OK" = 1 ] || todo "pip install gagal; lihat pesan di atas lalu jalankan installer lagi."

# ---------------------------------------------------------------------------------------------------------------
head_ "4. Rahasia di Keychain (akun 'bakom')"
describe() {
  case "$1" in
    bakom-neon-url) echo "DATABASE_URL Neon produksi (postgresql://...)" ;;
    bakom-typesafe) echo "TYPESAFE_API_KEY (label Jev)" ;;
    bakom-apify) echo "APIFY_TOKEN (Apify, berbayar)" ;;
    bakom-citizen-hmac) echo "CITIZEN_HMAC_KEY (>= 32 karakter, HARUS sama dengan kunci yang dipakai sebelumnya)" ;;
  esac
}
valid_secret() {
  case "$1" in
    bakom-neon-url) case "$2" in postgres://*|postgresql://*) return 0 ;; esac
                    echo "    harus diawali postgres:// atau postgresql://"; return 1 ;;
    bakom-citizen-hmac) [ "${#2}" -ge 32 ] && return 0; echo "    minimal 32 karakter"; return 1 ;;
  esac
  return 0
}
for item in $KEYCHAIN_ITEMS; do
  if has_key "$item"; then ok "Keychain $item ada"; continue; fi
  if [ "$DRY_RUN" = 1 ]; then echo "  [dry-run] cek Keychain $item; bila belum ada, tanya nilainya lalu: security add-generic-password -s $item -a bakom -w <tersembunyi>"; continue; fi
  if ! is_tty; then todo "Isi Keychain $item: $(describe "$item") (jalankan installer di Terminal)"; continue; fi
  echo "  $item belum ada: $(describe "$item")"
  saved=0
  for _ in 1 2 3; do
    read -r -s -p "    tempel nilainya (tidak tampil; kosongkan untuk lewati): " value; echo
    [ -z "$value" ] && break
    valid_secret "$item" "$value" || continue
    # The value is passed as an argument for an instant (visible to this user's own `ps`); never echoed or logged.
    if security add-generic-password -U -s "$item" -a bakom -w "$value"; then saved=1; fi
    break
  done
  value=""
  if [ "$saved" = 1 ]; then ok "Keychain $item disimpan"; else todo "Isi Keychain $item: $(describe "$item") (jalankan installer lagi)"; fi
done

# ---------------------------------------------------------------------------------------------------------------
head_ "5. Claude Code (narasi laporan) dan lark-cli (DM laporan)"
if [ "$DRY_RUN" = 1 ]; then
  echo "  [dry-run] cek: claude -p \"balas persis: ok\" dan lark-cli doctor (bot_identity)"
elif claude_bin="$(command -v claude)"; then
  in_plist_path "$(dirname "$claude_bin")" || warn "claude ada di $(dirname "$claude_bin"), di luar PATH plist daily-report"
  answer="$(with_timeout 120 claude -p "balas persis: ok" 2>/dev/null)"
  case "$(printf '%s' "$answer" | tr '[:upper:]' '[:lower:]')" in
    *ok*) ok "claude -p berjalan (login Claude Code aktif)" ;;
    *) todo "Claude Code belum login: jalankan  claude  sekali, ketik /login, lalu keluar. (Tanpa ini narasi memakai templat.)" ;;
  esac
else
  todo "Pasang Claude Code: curl -fsSL https://claude.ai/install.sh | bash   lalu  claude  > /login. (Tanpa ini narasi memakai templat.)"
fi

if [ "$DRY_RUN" = 1 ]; then
  :
elif lark_bin="$(command -v lark-cli)"; then
  in_plist_path "$(dirname "$lark_bin")" || warn "lark-cli ada di $(dirname "$lark_bin"), di luar PATH plist deliver"
  doctor="$(with_timeout 60 lark-cli doctor 2>/dev/null)"
  if printf '%s' "$doctor" | "$PY" -c '
import json, sys
d = json.load(sys.stdin)
bot = [c for c in d.get("checks", []) if c.get("name") == "bot_identity"]
sys.exit(0 if d.get("ok") and bot and bot[0].get("status") == "pass" else 1)' 2>/dev/null; then
    ok "lark-cli login sebagai bot"
  else
    todo "lark-cli belum siap: lark-cli config init (app id + secret bot), lalu cek: lark-cli doctor"
  fi
else
  todo "Pasang lark-cli: brew install node && npm install -g @larksuite/cli && lark-cli config init"
fi

# ---------------------------------------------------------------------------------------------------------------
head_ "6. Uji mandiri (baca saja: render Daily Brief kemarin dari Neon, tanpa narasi, tanpa --store)"
YESTERDAY="$(TZ=Asia/Jakarta date -v-1d +%F)"
OUT_DIR="/tmp/bakom-selftest-$YESTERDAY"
# Narrative off: drop every PATH entry holding `claude`, so reports/writer.py falls back to the template text.
NO_CLAUDE_PATH=""
IFS=: read -r -a path_parts <<< "$PATH"
for d in "${path_parts[@]}"; do
  [ -x "$d/claude" ] && continue
  NO_CLAUDE_PATH="${NO_CLAUDE_PATH:+$NO_CLAUDE_PATH:}$d"
done
SELFTEST=("$REPO/deploy/imac/neon-env.sh" "$REPO/pipeline/run-with-keys.sh" report --kind daily --date "$YESTERDAY" --out "$OUT_DIR")
if [ "$DRY_RUN" = 1 ]; then
  echo "  [dry-run] PATH=<tanpa claude> ${SELFTEST[*]}"
elif [ "$VENV_OK" != 1 ] || [ "$CHROME" != 1 ] || ! has_key bakom-neon-url; then
  todo "Uji mandiri dilewati (butuh venv, Chrome, dan Keychain bakom-neon-url); jalankan installer lagi setelah lengkap."
else
  mkdir -p "$OUT_DIR"
  if (cd "$REPO" && PATH="$NO_CLAUDE_PATH" with_timeout 600 "${SELFTEST[@]}") && ls "$OUT_DIR"/*.pdf >/dev/null 2>&1; then
    ok "uji mandiri: PDF $YESTERDAY dibuat di $OUT_DIR (buka untuk dicek)"
  else
    todo "Uji mandiri gagal; lihat pesan di atas. Ulangi manual: ${SELFTEST[*]}"
  fi
fi

# ---------------------------------------------------------------------------------------------------------------
head_ "7. Tugas launchd (com.bakom.feed, search, daily-report, deliver, report-worker)"
LA_DIR="$HOME/Library/LaunchAgents"
GUI="gui/$(id -u)"
RENDER_DIR="$(mktemp -d "${TMPDIR:-/tmp}/bakom-plist.XXXXXX")"
trap 'rm -rf "$RENDER_DIR"' EXIT
pending=""
for l in $LABELS; do
  f="com.bakom.$l.plist"
  sed -e "s#__REPO__#$REPO#g" -e "s#__HOME__#$HOME#g" "$SRC_DIR/$f" > "$RENDER_DIR/$f"
  if ! plutil -lint -s "$RENDER_DIR/$f"; then todo "plist $f tidak valid"; continue; fi
  if cmp -s "$RENDER_DIR/$f" "$LA_DIR/$f" && launchctl print "$GUI/com.bakom.$l" >/dev/null 2>&1; then
    ok "com.bakom.$l sudah terpasang dan aktif"
  else
    pending="$pending $l"
  fi
done

if [ -n "$pending" ]; then
  load=0
  if [ "$DRY_RUN" = 1 ]; then
    load=1
  elif [ "$VENV_OK" != 1 ] || ! has_key bakom-neon-url; then
    todo "Tugas launchd belum dipasang (butuh venv dan Keychain bakom-neon-url); jalankan installer lagi."
  elif [ "$ASSUME_YES" = 1 ]; then
    load=1
  elif is_tty; then
    echo "  Memasang tugas berarti com.bakom.feed LANGSUNG menulis ke Neon, dan 07.10 WIB menarik Apify (berbayar)."
    echo "  Pastikan laptop sudah berhenti menulis ke Neon (README langkah 7)."
    echo "  com.bakom.report-worker butuh migrasi 023_report_jobs di Neon (tanpa itu ia keluar dan dicoba lagi tiap 5 menit)."
    read -r -p "  Pasang sekarang? ketik 'ya': " reply
    [ "$reply" = "ya" ] && load=1
  fi
  if [ "$load" = 1 ]; then
    act mkdir -p "$LA_DIR" "$HOME/Library/Logs/bakom"
    for l in $pending; do
      f="com.bakom.$l.plist"
      if [ "$DRY_RUN" = 0 ]; then launchctl bootout "$GUI/com.bakom.$l" 2>/dev/null; fi
      [ "$DRY_RUN" = 1 ] && echo "  [dry-run] launchctl bootout $GUI/com.bakom.$l (jika aktif)"
      act cp "$RENDER_DIR/$f" "$LA_DIR/$f"
      if act launchctl bootstrap "$GUI" "$LA_DIR/$f"; then
        [ "$DRY_RUN" = 1 ] || ok "com.bakom.$l dipasang"
      else
        todo "launchctl bootstrap com.bakom.$l gagal; cek: launchctl print $GUI/com.bakom.$l"
      fi
    done
  elif [ "$DRY_RUN" = 0 ] && [ "$VENV_OK" = 1 ] && has_key bakom-neon-url; then
    todo "Pasang tugas launchd setelah laptop berhenti menulis ke Neon: bash $REPO/deploy/imac/install.sh --yes"
  fi
fi

# ---------------------------------------------------------------------------------------------------------------
echo
echo "================ RINGKASAN ================"
echo "OK (${#OKS[@]}):"
for m in "${OKS[@]}"; do echo "  - $m"; done
if [ "${#TODOS[@]}" -eq 0 ]; then
  echo "Semua siap. Log: ~/Library/Logs/bakom/{feed,search,daily-report,deliver,report-worker}.log"
else
  echo "MASIH PERLU DILAKUKAN (${#TODOS[@]}):"
  i=1
  for m in "${TODOS[@]}"; do echo "  $i. $m"; i=$((i + 1)); done
  echo "Setelah itu jalankan lagi: bash $REPO/deploy/imac/install.sh"
fi
[ "$DRY_RUN" = 1 ] && echo "(dry-run: tidak ada yang diubah)"
exit 0

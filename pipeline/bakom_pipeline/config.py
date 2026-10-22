"""Paths, environment and time helpers shared by every step."""
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

REPO_DIR = Path(__file__).resolve().parents[2]
# Containers set BAKOM_RAW_DIR to a volume (the installed package has no repo around it).
RAW_DIR = Path(os.environ.get("BAKOM_RAW_DIR") or REPO_DIR / "data" / "raw")
WEB_ENV = REPO_DIR / "web" / ".env.local"
WIB = ZoneInfo("Asia/Jakarta")
# "compatible;" form: some outlets (Tribunnews) answer 403 to a UA that does not start with Mozilla/5.0.
USER_AGENT = "Mozilla/5.0 (compatible; BakomCOMINT/0.1; monitoring berita nasional Bakom RI)"


def env(name: str) -> str:
    """Process env first, then web/.env.local (the app's gitignored secrets file)."""
    value = os.environ.get(name, "").strip()
    if value or not WEB_ENV.exists():
        return value
    for line in WEB_ENV.read_text(encoding="utf-8").splitlines():
        key, sep, val = line.partition("=")
        if sep and key.strip() == name:
            return val.strip().strip('"').strip("'")
    return ""


def database_url() -> str:
    url = env("DATABASE_URL")
    if not url:
        raise SystemExit("DATABASE_URL belum diisi (env atau web/.env.local)")
    return url


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def wib_date(ts: datetime) -> str:
    return ts.astimezone(WIB).date().isoformat()


def parse_since(text: str) -> timedelta:
    """'24h' / '3d' / '90m' -> timedelta."""
    m = re.fullmatch(r"\s*(\d+)\s*([mhd])\s*", text or "")
    if not m or int(m.group(1)) == 0:
        raise ValueError(f"--since tidak valid: {text!r} (contoh: 24h, 3d, 90m)")
    n, unit = int(m.group(1)), m.group(2)
    return {"m": timedelta(minutes=n), "h": timedelta(hours=n), "d": timedelta(days=n)}[unit]


def interval_min(name: str, default: int) -> int:
    """Schedule interval in minutes from the process env (BAKOM_RSS_INTERVAL_MIN, BAKOM_SEARCH_INTERVAL_MIN)."""
    raw = os.environ.get(name, "").strip() or str(default)
    if not raw.isdigit() or not 1 <= int(raw) <= 59:
        raise SystemExit(f"{name} harus 1..59 menit, bukan {raw!r}")
    return int(raw)

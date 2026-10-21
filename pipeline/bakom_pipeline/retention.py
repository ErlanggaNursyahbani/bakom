"""Daily retention prune (docs/ops/klasifikasi-data.md §4): expired sessions, login attempts > 90 days,
raw source files (news 30 days, citizen posts 7 days). Audit exports expire by bucket lifecycle
(deploy/README.md); audit_log itself is never pruned."""
from pathlib import Path

import psycopg

from .config import RAW_DIR
from .ingest import prune_raw

LOGIN_ATTEMPTS_KEEP_DAYS = 90


def run(con: psycopg.Connection, raw_dir: Path = RAW_DIR) -> dict:
    with con.transaction():
        sessions = con.execute("delete from sessions where expires_at <= now()").rowcount
        attempts = con.execute(
            "delete from login_attempts where ts < now() - make_interval(days => %s)", (LOGIN_ATTEMPTS_KEEP_DAYS,)
        ).rowcount
    files = prune_raw(raw_dir)
    return {"rows_in": 0, "rows_out": sessions + attempts + files,
            "sessions": sessions, "login_attempts": attempts, "raw_files": files}

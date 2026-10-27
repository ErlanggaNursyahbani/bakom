"""Frequent ingest for `serve`: RSS every 5 minutes with conditional GET, and Google News + GDELT
recent search every 15 minutes. Both insert only articles the table does not have yet (by canonical
url; Google News rows also by (title, outlet)), so the caller labels and scores only when something
new arrived."""
import json
import os
from datetime import timedelta
from pathlib import Path

import httpx
import psycopg

from . import db
from .backfill import drop_seen_titles, known_titles, pull_gnews
from .config import RAW_DIR, interval_min, now_utc, wib_date
from .ingest import pull_gdelt, pull_rss, upsert_articles, upsert_series
from .issues import ISSUES
from .normalize import dedupe
from .sources import gdelt

RSS_SINCE = timedelta(hours=24)
SEARCH_WINDOW = timedelta(hours=1)  # Google News when:1h, GDELT 60min: each window spans 4 runs, so a skipped run loses nothing
SEARCH_GNEWS_DEADLINE_S = 5 * 60
LABEL_LIMIT = 500                   # per run; newest first, so new articles go before any stub backlog
VALIDATORS_FILE = "rss_validators.json"  # {feed url: [etag, last_modified]}; losing it costs one full fetch per feed


def load_validators(raw_dir: Path) -> dict[str, list]:
    try:
        return json.loads((raw_dir / VALIDATORS_FILE).read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return {}


def save_validators(raw_dir: Path, validators: dict[str, list]) -> None:
    raw_dir.mkdir(parents=True, exist_ok=True)
    tmp = raw_dir / f"{VALIDATORS_FILE}.tmp"
    tmp.write_text(json.dumps(validators, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, raw_dir / VALIDATORS_FILE)


def new_only(con: psycopg.Connection, rows: list[dict]) -> list[dict]:
    """Rows whose canonical url is not in `articles` yet."""
    if not rows:
        return []
    have = {r["url"] for r in con.execute("select url from articles where url = any(%s)",
                                          ([r["url"] for r in rows],)).fetchall()}
    return [r for r in rows if r["url"] not in have]


def ingest_rss(con: psycopg.Connection, raw_dir: Path = RAW_DIR, http: httpx.Client | None = None) -> dict:
    validators = load_validators(raw_dir)
    rows, status, seen = pull_rss(http or httpx.Client(), RSS_SINCE, raw_dir, validators)
    new = new_only(con, dedupe(rows))
    inserted = upsert_articles(con, new) if new else 0
    save_validators(raw_dir, seen)
    for source, value in status.items():
        if isinstance(value, str):
            db.source_error(con, source, value)
        else:
            db.source_ok(con, source, value)
    failed = sorted(s for s, v in status.items() if isinstance(v, str))
    if len(failed) == len(status):
        raise RuntimeError("semua feed gagal: " + "; ".join(f"{s}: {status[s]}" for s in failed[:5]))
    return {"rows_in": len(rows), "rows_out": inserted, "not_modified": sum(v is None for v in status.values()),
            "changed": sum(isinstance(v, int) for v in status.values()), "sources_failed": failed}


def recent_query(keywords: list[str]) -> str:
    return f"{gdelt.or_terms(keywords)} when:1h"


def pull_search(keys: list[str], raw_dir: Path = RAW_DIR, http: httpx.Client | None = None,
                gdelt_client: gdelt.Client | None = None) -> dict:
    """Network only (no DB), so it runs without the run lock. GDELT's 7-day timeline (momentum
    baseline) is fetched once an hour, in the first search run of the hour."""
    http = http or httpx.Client()
    today = wib_date(now_utc())
    jobs = [(today, k, recent_query(ISSUES[k]["keywords"])) for k in keys if k in ISSUES]
    n_rows, _, n_errors, n_ok = pull_gnews(http, jobs, raw_dir, deadline_s=SEARCH_GNEWS_DEADLINE_S)
    with_timeline = now_utc().minute < interval_min("BAKOM_SEARCH_INTERVAL_MIN", 15)
    client = gdelt_client or gdelt.Client(http, pace_file=raw_dir / gdelt.PACE_FILE)
    g_rows, points, _, g_errors = pull_gdelt(client, [j[1] for j in jobs], SEARCH_WINDOW, raw_dir, timeline=with_timeline)
    return {"gnews": (n_rows, n_errors, n_ok), "gdelt": (g_rows, g_errors, len(jobs) - len(g_errors)),
            "points": points, "timeline": with_timeline}


def write_search(con: psycopg.Connection, pulled: dict | Exception) -> dict:
    if isinstance(pulled, Exception):
        raise pulled
    (n_rows, n_errors, n_ok), (g_rows, g_errors, g_ok) = pulled["gnews"], pulled["gdelt"]
    rows = drop_seen_titles(new_only(con, dedupe(g_rows + n_rows)), known_titles(con))
    inserted = upsert_articles(con, rows) if rows else 0
    upsert_series(con, pulled["points"])
    for source, errors, ok in (("gnews", n_errors, n_ok), ("gdelt", g_errors, g_ok)):
        if ok:  # ok before error: after a partial failure last_error_at >= last_ok_at, i.e. degraded
            n = con.execute("select count(*) as n from articles where source = %s and published_at > now() - interval '24 hours'",
                            (f"pipeline:{source}",)).fetchone()["n"]
            db.source_ok(con, source, n)
        if errors:
            db.source_error(con, source, f"{len(errors)} kueri gagal: " + "; ".join(errors[:5]))
    if not n_ok and not g_ok:
        raise RuntimeError("semua sumber gagal: " + "; ".join((n_errors + g_errors)[:5]))
    return {"rows_in": len(n_rows) + len(g_rows), "rows_out": inserted, "gnews_rows": len(n_rows),
            "gdelt_rows": len(g_rows), "series_points": len(pulled["points"]), "timeline": pulled["timeline"],
            "gnews_errors": n_errors[:5], "gdelt_errors": g_errors[:5]}

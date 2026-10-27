"""Ingest flow: pull RSS + GDELT, persist every raw pull, upsert deduped articles and GDELT volume series."""
import json
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit

import httpx
import psycopg
from psycopg.types.json import Jsonb

from . import db
from .config import RAW_DIR, now_utc, wib_date
from .issues import ISSUES
from .normalize import dedupe
from .privacy import CITIZEN_RAW_KEEP_DAYS, CITIZEN_SOURCES, scrub_citizen
from .sources import gdelt, rss

log = logging.getLogger(__name__)

# Outlets GDELT sees whose feeds are dead (see sources/rss.py), so their domain still gets a proper name.
EXTRA_OUTLETS = {
    "kompas.com": "Kompas", "kompas.id": "Kompas", "kompas.tv": "Kompas TV", "bisnis.com": "Bisnis",
    "thejakartapost.com": "The Jakarta Post", "jakartaglobe.id": "Jakarta Globe", "suara.com": "Suara",
    "merdeka.com": "Merdeka", "tirto.id": "Tirto", "idntimes.com": "IDN Times", "beritasatu.com": "Beritasatu",
    "jawapos.com": "Jawa Pos", "tempo.co": "Tempo", "antaranews.com": "Antara", "metrotvnews.com": "Metro TV",
}
GDELT_SERIES = "issue:{key}:gdelt_articles"
RAW_KEEP_DAYS = 30  # docs/ops/klasifikasi-data.md: raw news responses are kept 30 days


def site_of(host: str) -> str:
    """news.detik.com -> detik.com, nasional.kontan.co.id -> kontan.co.id."""
    labels = host.lower().removeprefix("www.").split(".")
    keep = 3 if len(labels) >= 3 and labels[-2] in ("co", "or", "go", "ac", "web", "my") else 2
    return ".".join(labels[-keep:])


def outlet_by_domain() -> dict[str, str]:
    names = {site_of(urlsplit(url).hostname or ""): outlet for _, outlet, url, _ in rss.FEEDS}
    return {**names, **EXTRA_OUTLETS}  # EXTRA wins: antaranews.com is "Antara", not the last feed's "Antara English"


def persist_raw(source: str, records: list[dict], fetched_at: datetime, raw_dir: Path = RAW_DIR,
                public_handles: frozenset[str] = frozenset()) -> None:
    """Append raw records to data/raw/<source>/<WIB date>.jsonl, one line each.
    Citizen sources get their handles pseudonymised first (privacy.py)."""
    if not records:
        return
    if source in CITIZEN_SOURCES:
        records = [scrub_citizen(r, public_handles=public_handles) for r in records]
    path = raw_dir / source / f"{wib_date(fetched_at)}.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    stamp = fetched_at.isoformat()
    with path.open("a", encoding="utf-8") as fh:
        for rec in records:
            fh.write(json.dumps({"fetched_at": stamp, **rec}, ensure_ascii=False, default=str) + "\n")


def prune_raw(raw_dir: Path = RAW_DIR, keep_days: int = RAW_KEEP_DAYS, today: str | None = None) -> int:
    """Delete data/raw/<source>/<date>.jsonl files older than the retention window (citizen sources: 7 days).
    Returns files removed."""
    day = datetime.fromisoformat(today or wib_date(now_utc()))
    cutoffs = {days: (day - timedelta(days=days)).date().isoformat() for days in (keep_days, CITIZEN_RAW_KEEP_DAYS)}
    removed = 0
    for path in raw_dir.glob("*/*.jsonl"):
        days = CITIZEN_RAW_KEEP_DAYS if path.parent.name in CITIZEN_SOURCES else keep_days
        if path.stem < cutoffs[days]:
            path.unlink()
            removed += 1
    for path in raw_dir.glob("apify/*/*.jsonl"):  # apify/<platform>/<WIB date>_<run id>.jsonl: citizen posts
        if path.stem[:10] < cutoffs[CITIZEN_RAW_KEEP_DAYS]:
            path.unlink()
            removed += 1
    return removed


def pull_rss(http: httpx.Client, since: timedelta, raw_dir: Path,
             validators: dict[str, list] | None = None) -> tuple[list[dict], dict, dict[str, list]]:
    """All feeds in parallel, conditionally when `validators` ({url: [etag, last_modified]}) has the
    feed. Returns (article rows, {source: items_24h | None when 304 | error str}, validators for next time)."""
    fetched = now_utc()
    cutoff = fetched - since
    day_ago = fetched - timedelta(hours=24)
    validators = validators or {}
    rows, status, seen = [], {}, {}

    def one(feed):
        url = feed[2]
        body, got = rss.fetch_feed(http, url, *validators.get(url, (None, None)))
        return got, None if body is None else rss.parse(body)

    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(one, f) for f in rss.FEEDS]
        for fut, feed in zip(futures, rss.FEEDS):
            slug, outlet, url, lang = feed
            try:
                got, items = fut.result()
            except Exception as exc:  # noqa: BLE001 - one dead feed must not stop the others
                status[f"rss:{slug}"] = f"{type(exc).__name__}: {exc}"[:300]
                if url in validators:
                    seen[url] = validators[url]
                continue
            if any(got):
                seen[url] = list(got)
            if items is None:  # 304: nothing new in this feed
                status[f"rss:{slug}"] = None
                continue
            persist_raw("rss", [{"feed": slug, **i} for i in items], fetched, raw_dir)
            recent = 0
            for item in items:
                row = rss.to_row(item, slug, outlet, lang, fetched.isoformat())
                if row is None:
                    continue
                ts = row["published_at"]
                if ts is not None and ts >= day_ago:
                    recent += 1
                if ts is None or ts >= cutoff:
                    rows.append(row)
            status[f"rss:{slug}"] = recent
    return rows, status, seen


def pull_gdelt(client: gdelt.Client, keys: list[str], since: timedelta, raw_dir: Path,
               timeline: bool = True) -> tuple[list, list, int, list]:
    """Per issue: artlist over `since` + (unless timeline=False) the 7-day volume timeline.
    Returns (rows, series points, articles seen in the last 24 h, per-issue errors)."""
    names = outlet_by_domain()
    rows, points, errors, recent = [], [], [], 0
    day_ago = now_utc() - timedelta(hours=24)
    for key in keys:
        query = gdelt.build_query(ISSUES[key]["keywords"])
        try:
            fetched = now_utc()
            arts = client.artlist(query, gdelt.timespan(since.total_seconds()))
            persist_raw("gdelt", [{"mode": "artlist", "issue": key, **a} for a in arts], fetched, raw_dir)
            points_7d = []
            if timeline:
                fetched = now_utc()
                points_7d = client.timeline(query, "7d")
                persist_raw("gdelt", [{"mode": "timelinevolraw", "issue": key, **p} for p in points_7d], fetched, raw_dir)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{key}: {type(exc).__name__}: {exc}"[:200])
            log.warning("gdelt %s gagal: %s", key, exc)
            continue
        for a in arts:
            row = gdelt.to_row(a, key, names, fetched.isoformat())
            if row:
                rows.append(row)
                recent += row["published_at"] is not None and row["published_at"] >= day_ago
        for p in points_7d:
            ts = gdelt.parse_seendate(p.get("date"))
            if ts is not None and p.get("value") is not None:
                points.append((GDELT_SERIES.format(key=key), ts, float(p["value"])))
    return rows, points, recent, errors


def upsert_articles(con: psycopg.Connection, rows: list[dict]) -> int:
    """Insert new articles; for an existing pipeline article only merge GDELT issue hints.
    Seed/manual articles are never touched. Returns how many rows were new."""
    inserted = 0
    with con.transaction():
        for r in rows:
            got = con.execute(
                """insert into articles (url, title, outlet, published_at, snippet, lang, source, raw_id, provenance)
                   values (%(url)s, %(title)s, %(outlet)s, %(published_at)s, %(snippet)s, %(lang)s,
                           %(source)s, %(raw_id)s, %(provenance)s)
                   on conflict (url) do update set provenance = jsonb_set(
                       coalesce(articles.provenance, '{}'), '{gdelt_issues}',
                       (select coalesce(jsonb_agg(distinct x), '[]') from jsonb_array_elements(
                           coalesce(articles.provenance->'gdelt_issues', '[]')
                           || coalesce(excluded.provenance->'gdelt_issues', '[]')) x))
                     where articles.source like 'pipeline:%%' and excluded.provenance ? 'gdelt_issues'
                   returning (xmax = 0) as inserted""",
                {**r, "provenance": Jsonb(r["provenance"])},
            ).fetchone()
            inserted += bool(got and got["inserted"])
    return inserted


def upsert_series(con: psycopg.Connection, points: list[tuple]) -> None:
    with con.transaction():
        for key in {p[0] for p in points}:
            issue = key.split(":")[1]
            con.execute(
                """insert into series_meta (series_key, label, unit, note, provenance) values (%s, %s, %s, %s, %s)
                   on conflict (series_key) do nothing""",
                (key, f"Volume artikel GDELT: {issue}", "artikel per interval",
                 "GDELT DOC 2.0 timelinevolraw, sumber berbasis Indonesia, interval UTC sesuai GDELT",
                 Jsonb({"pipeline": "ingest", "source": "gdelt"})),
            )
        con.cursor().executemany(
            "insert into series (series_key, ts, value) values (%s, %s, %s) "
            "on conflict (series_key, ts) do update set value = excluded.value",
            points,
        )


def run(con: psycopg.Connection | None, since: timedelta, issue_keys: list[str], raw_dir: Path = RAW_DIR,
        http: httpx.Client | None = None, gdelt_client: gdelt.Client | None = None) -> dict:
    """con=None is a dry run: sources are pulled and raw files written, nothing goes to the DB."""
    http = http or httpx.Client()
    keys = [k for k in issue_keys if k in ISSUES]
    rss_rows, rss_status, _ = pull_rss(http, since, raw_dir)
    client = gdelt_client or gdelt.Client(http, pace_file=raw_dir / gdelt.PACE_FILE)
    g_rows, points, g_recent, g_errors = pull_gdelt(client, keys, since, raw_dir)
    g_ok = len(g_errors) < len(keys)
    rows = dedupe(rss_rows + g_rows)
    failed = sorted(s for s, v in rss_status.items() if isinstance(v, str)) + (["gdelt"] if g_errors else [])
    inserted, pruned = 0, 0
    if con is not None:
        con = db.alive(con)  # the pulls above take minutes; a dropped connection must not lose them
        pruned = prune_raw(raw_dir)
        inserted = upsert_articles(con, rows)
        upsert_series(con, points)
        for source, value in rss_status.items():
            if isinstance(value, str):
                db.source_error(con, source, value)
            else:
                db.source_ok(con, source, value)
        # ok before error: after a partial failure last_error_at >= last_ok_at, i.e. degraded.
        if g_ok:
            db.source_ok(con, "gdelt", g_recent)
        if g_errors:
            db.source_error(con, "gdelt", f"{len(g_errors)}/{len(keys)} kueri gagal: " + "; ".join(g_errors))
    ok_sources = sum(not isinstance(v, str) for v in rss_status.values()) + g_ok
    if ok_sources == 0:
        raise RuntimeError("semua sumber gagal: " + "; ".join(failed))
    return {"rows_in": len(rss_rows) + len(g_rows), "rows_out": inserted, "unique": len(rows),
            "series_points": len(points), "sources_ok": ok_sources, "sources_failed": failed,
            "gdelt_errors": g_errors, "raw_files_pruned": pruned}

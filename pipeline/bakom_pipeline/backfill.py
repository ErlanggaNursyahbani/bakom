"""Backfill flow: rebuild the last N days from sources that can be queried by date.

The live RSS feeds only hold their newest items, so `run` cannot fill past days. Per WIB day this
pulls Google News RSS search (one OR query per issue, `after:`/`before:`) and GDELT DOC 2.0 artlist
(absolute start/end), plus one GDELT volume timeline per issue over the whole range so momentum has
a baseline. Then the new articles are labelled and one edition is scored per day D with
as_of = D 07:00 WIB over D-1 07:00 -> D 07:00. score.run never touches an edition the pipeline did
not create (the curated 2026-10-20), and says so.
"""
import logging
import time
from datetime import date, datetime, timedelta
from datetime import time as dtime
from itertools import pairwise
from pathlib import Path
from urllib.parse import urlencode, urlsplit

import httpx
import psycopg

from . import db, score
from .config import RAW_DIR, WIB, now_utc, wib_date
from .ingest import GDELT_SERIES, outlet_by_domain, persist_raw, site_of, upsert_articles, upsert_series
from .issues import ISSUES
from .normalize import article_row, dedupe
from .sources import gdelt, rss

log = logging.getLogger(__name__)

GNEWS_API = "https://news.google.com/rss/search"
GNEWS_INTERVAL_S = 1.5        # politeness: >= 1 s between requests
GNEWS_ATTEMPTS = 4            # 429/5xx retried after 5, 10, 20 s
GNEWS_BACKOFF_S = 5.0
GNEWS_DEADLINE_S = 20 * 60    # the whole Google News pull
TIMELINE_CHUNK = timedelta(days=7)
EDITION_HOUR = score.EDITION_HOUR
SOURCES = score.SOURCES


def edition_windows(today: date, days: int) -> list[tuple[str, datetime, datetime]]:
    """(D, D-1 07:00 WIB, D 07:00 WIB) for D in today-days .. today-1, oldest first."""
    out = []
    for n in range(days, 0, -1):
        end = datetime.combine(today - timedelta(days=n), dtime(EDITION_HOUR), WIB)
        out.append((end.date().isoformat(), end - timedelta(days=1), end))
    return out


def pull_days(today: date, days: int) -> list[date]:
    """WIB calendar days the edition windows touch: today-days-1 .. today-1."""
    return [today - timedelta(days=n) for n in range(days + 1, 0, -1)]


def day_window(day: date) -> tuple[datetime, datetime]:
    start = datetime.combine(day, dtime(0), WIB)
    return start, start + timedelta(days=1)


def gnews_query(keywords: list[str], day: date) -> str:
    return f"{gdelt.or_terms(keywords)} after:{day.isoformat()} before:{(day + timedelta(days=1)).isoformat()}"


def gnews_url(query: str) -> str:
    return f"{GNEWS_API}?{urlencode({'q': query, 'hl': 'id', 'gl': 'ID', 'ceid': 'ID:id'})}"


def fetch_gnews(http: httpx.Client, url: str, sleep=time.sleep) -> bytes:
    """rss.fetch (byte cap, 40 s deadline, same-site redirects) with backoff on 429/5xx."""
    for attempt in range(GNEWS_ATTEMPTS):
        try:
            return rss.fetch(http, url)
        except httpx.HTTPStatusError as exc:
            code = exc.response.status_code
            if (code != 429 and code < 500) or attempt == GNEWS_ATTEMPTS - 1:
                raise
        sleep(GNEWS_BACKOFF_S * 2 ** attempt)
    raise AssertionError("unreachable")


def gnews_row(item: dict, issue_key: str, names: dict[str, str], fetched_at: str) -> dict | None:
    """Google News item -> article row. The link is a Google redirect whose id is encrypted, so the
    publisher URL cannot be recovered without fetching; the row keeps the redirect (minus ?oc=5) as
    its url and the publisher's site from <source>."""
    src = item.get("source") or {}
    domain = site_of(urlsplit(src["href"]).hostname or "") if src.get("href") else None
    title = item.get("title") or ""
    if src.get("title"):
        title = title.removesuffix(f" - {src['title']}")
    return article_row(
        url=(item.get("link") or "").split("?")[0], title=title,
        outlet=names.get(domain or "") or src.get("title") or domain, published_at=rss.published_at(item),
        snippet=None, lang="id", source="pipeline:gnews",  # the description only repeats title + outlet
        provenance={"gnews_issues": [issue_key], "gnews_link": item.get("link"), "source_url": src.get("href"),
                    "source_domain": domain, "fetched_at": fetched_at},
    )


def pull_gnews(http: httpx.Client, jobs: list[tuple[str, str, str]], raw_dir: Path, sleep=time.sleep,
               deadline_s: float = GNEWS_DEADLINE_S) -> tuple[list[dict], dict[str, int], list[str], int]:
    """One query per (day, issue key, query) job, sequential. Returns (rows, rows per day, errors, ok queries)."""
    names = outlet_by_domain()
    rows, per_day, errors, ok = [], dict.fromkeys((d for d, _, _ in jobs), 0), [], 0
    deadline = time.monotonic() + deadline_s
    for i, (day, key, query) in enumerate(jobs):
        if time.monotonic() > deadline:
            errors.append(f"batas waktu {deadline_s / 60:g} menit tercapai; sisa kueri dilewati")
            break
        if i:
            sleep(GNEWS_INTERVAL_S)
        try:
            fetched = now_utc()
            items = rss.parse(fetch_gnews(http, gnews_url(query), sleep))
        except Exception as exc:  # noqa: BLE001 - one failed query must not stop the others
            errors.append(f"{day} {key}: {type(exc).__name__}: {exc}"[:200])
            if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == 429:
                errors.append("Google News membatasi permintaan; sisa kueri dilewati")
                break
            continue
        persist_raw("gnews", [{"issue": key, "day": day, "query": query, **it} for it in items], fetched, raw_dir)
        got = [r for it in items if (r := gnews_row(it, key, names, fetched.isoformat()))]
        rows += got
        per_day[day] += len(got)
        ok += 1
    return rows, per_day, errors, ok


def timeline_chunks(days: list[date]) -> list[tuple[datetime, datetime]]:
    """7-day windows ending at the last day, back to 7 days before the first day (momentum baseline).
    Exactly 7 days each, like `run`'s timespan=7d, so GDELT answers in the same hourly buckets the
    series already holds; a longer span comes back daily and would double-count against them."""
    first, end = day_window(days[0])[0] - timedelta(days=7), day_window(days[-1])[1]
    chunks = []
    while end > first:
        chunks.append((end - TIMELINE_CHUNK, end))
        end -= TIMELINE_CHUNK
    return chunks


def is_hourly(points: list[dict]) -> bool:
    ts = sorted(t for p in points if (t := gdelt.parse_seendate(p.get("date"))))
    return len(ts) < 2 or min(b - a for a, b in pairwise(ts)) == timedelta(hours=1)


def pull_gdelt(client: gdelt.Client, keys: list[str], days: list[date],
               raw_dir: Path) -> tuple[list[dict], list[tuple], dict[str, int], list[str], int]:
    """artlist per (day, issue) + the volume timeline per issue in 7-day chunks.
    Returns (rows, series points, rows per day, errors, ok calls)."""
    names = outlet_by_domain()
    rows, points, errors, ok = [], [], [], 0
    per_day = {d.isoformat(): 0 for d in days}
    calls = [("artlist", day_window(d), k) for d in days for k in keys]
    calls += [("timelinevolraw", c, k) for k in keys for c in timeline_chunks(days)]
    for i, (mode, window, key) in enumerate(calls):
        if client.blocked:
            errors.append(f"GDELT membatasi permintaan; {len(calls) - i} kueri sisa dilewati")
            break
        query = gdelt.build_query(ISSUES[key]["keywords"])
        try:
            fetched = now_utc()
            if mode == "artlist":
                got = client.artlist(query, window=window)
            else:
                got = client.timeline(query, None, window=window)
            persist_raw("gdelt", [{"mode": mode, "issue": key, "window": [t.isoformat() for t in window], **a}
                                  for a in got], fetched, raw_dir)
            if mode == "timelinevolraw" and not is_hourly(got):
                raise ValueError("timeline tidak per jam; titik tidak disimpan")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{mode} {window[0]:%Y-%m-%d} {key}: {type(exc).__name__}: {exc}"[:200])
            continue
        ok += 1
        if mode == "artlist":
            new = [r for a in got if (r := gdelt.to_row(a, key, names, fetched.isoformat()))]
            rows += new
            per_day[wib_date(window[0])] += len(new)
            continue
        for p in got:
            ts = gdelt.parse_seendate(p.get("date"))
            if ts is not None and p.get("value") is not None:
                points.append((GDELT_SERIES.format(key=key), ts, float(p["value"])))
    return rows, points, per_day, errors, ok


def known_titles(con: psycopg.Connection) -> set[tuple[str, str]]:
    """Every pipeline article, not just the pulled days: Google re-dates a story by days between queries."""
    return {(r["title"].lower(), (r["outlet"] or "").lower()) for r in con.execute(
        "select title, outlet from articles where source like 'pipeline:%%'").fetchall()}


def drop_seen_titles(rows: list[dict], known: set[tuple[str, str]]) -> list[dict]:
    """A Google News url never equals the publisher url, so an article RSS or GDELT already has would
    count twice; drop Google News rows whose (title, outlet) is already known.
    shortcut: an outlet named differently by Google and our feed list still double-counts; fetch the
    redirect if that ever matters."""
    out = []
    for r in rows:
        k = (r["title"].lower(), (r["outlet"] or "").lower())
        if r["source"] == "pipeline:gnews" and k in known:
            continue
        known.add(k)
        out.append(r)
    return out


def ingest(con: psycopg.Connection, writer: psycopg.Connection | None, keys: list[str], today: date, days: int,
           raw_dir: Path = RAW_DIR, http: httpx.Client | None = None, gdelt_client: gdelt.Client | None = None) -> dict:
    """writer=None is a dry run: sources are pulled and raw files written, nothing goes to the DB."""
    http = http or httpx.Client()
    pdays = pull_days(today, days)
    jobs = [(d.isoformat(), k, gnews_query(ISSUES[k]["keywords"], d)) for d in pdays for k in keys]
    n_rows, n_per_day, n_errors, n_ok = pull_gnews(http, jobs, raw_dir)
    client = gdelt_client or gdelt.Client(http, pace_file=raw_dir / gdelt.PACE_FILE)
    g_rows, points, g_per_day, g_errors, g_ok = pull_gdelt(client, keys, pdays, raw_dir)
    con = db.alive(con)  # the pulls above take many minutes; a dropped connection must not lose them
    writer = None if writer is None else con
    rows = drop_seen_titles(dedupe(g_rows + n_rows), known_titles(con))
    gdelt_status = "ok" if not g_errors else "degraded" if g_ok else "failed"
    inserted = 0
    if writer is not None:
        inserted = upsert_articles(writer, rows)
        upsert_series(writer, points)
        day_ago = now_utc() - timedelta(hours=24)
        for source, src_rows, errors, ok in (("gnews", n_rows, n_errors, n_ok), ("gdelt", g_rows, g_errors, g_ok)):
            if ok:  # ok before error: after a partial failure last_error_at >= last_ok_at, i.e. degraded
                db.source_ok(writer, source, sum(r["published_at"] is not None and r["published_at"] >= day_ago
                                                 for r in src_rows))
            if errors:
                db.source_error(writer, source, f"backfill: {len(errors)} kueri gagal: " + "; ".join(errors[:5]))
    if not n_ok and not g_ok:
        raise RuntimeError("semua sumber gagal: " + "; ".join((n_errors + g_errors)[:5]))
    return {"rows_in": len(n_rows) + len(g_rows), "rows_out": inserted, "unique": len(rows),
            "per_day": {d: {"gnews": n_per_day[d], "gdelt": g_per_day[d]} for d in n_per_day},
            "series_points": len(points), "gdelt_status": gdelt_status,
            "gnews_errors": n_errors[:10], "gdelt_errors": g_errors[:10]}


def score_days(con: psycopg.Connection, today: date, days: int, dry_run: bool) -> dict:
    """Oldest first, so each day's vm_prev is the day before's fresh pipeline snapshot."""
    editions = []
    for date_, start, end in edition_windows(today, days):
        res = score.run(con, dry_run=dry_run, as_of=end, sources=SOURCES)
        counts = con.execute(
            """select count(*) as n, count(issue_key) as with_issue from articles
               where source like 'pipeline:%%' and published_at > %s and published_at <= %s""",
            (start, end)).fetchone()
        editions.append({"edition": date_, "articles": counts["n"], "with_issue": counts["with_issue"],
                         "issues": res["issues"], "written": res["rows_out"] > 0, "skipped": res["skipped"]})
    return {"rows_in": sum(e["articles"] for e in editions), "rows_out": sum(e["written"] for e in editions),
            "editions": editions}

"""Apify social connector: TikTok (clockworks/tiktok-scraper) and Instagram (apify/instagram-hashtag-scraper).

LOCKED by default. Every Apify run costs money, so `cli apify` refuses unless BAKOM_APIFY_ENABLED=1 and
APIFY_TOKEN is set (process env only, never a file; never printed or logged), --max-items is capped at
MAX_ITEMS, and --dry-run prints actor, input, window and estimated cost without any network call to Apify.
It is not on the Prefect schedule (flows.py); see pipeline/README.md "Apify (terkunci)".

One run per call, asynchronous as the Apify docs recommend for runs that may exceed run-sync's 300 s:
POST /acts/{actor}/runs (capped server-side with maxItems + maxTotalChargeUsd) -> poll the run -> read its
dataset. The items are written to data/raw/apify/<platform>/<WIB date>_<run id>.jsonl (handles pseudonymised,
7-day retention) before anything goes to `social_posts`.

Privacy (UU PDP, docs/CONTRACT.md §1): every author gets author_hash = HMAC(CITIZEN_HMAC_KEY, handle).
The real handle is kept only for verified accounts or handles in PUBLIC_HANDLES (officials, institutions,
media). Captions lose @mentions, e-mails and phone numbers (normalize.clean_text); a citizen's TikTok URL is
rebuilt from the video id so it carries no handle.
"""
import json
import logging
import math
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx
import psycopg
from psycopg.types.json import Jsonb

from . import db
from .config import RAW_DIR, env, now_utc, wib_date
from .issues import ISSUES, match_issues
from .normalize import clean_text
from .privacy import check_key, pseudonymise, scrub_citizen

log = logging.getLogger(__name__)

API = "https://api.apify.com/v2"
MAX_ITEMS = 500  # hard ceiling per run
TEXT_CHARS = 2000
POLL_DEADLINE_S = 30 * 60
TERMINAL = {"SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"}

# Prices are the Free-plan pay-per-event rates from the Apify Store pricing (checked 2026-10-23), the highest
# tier, so the estimate is an upper bound; paid plans are cheaper. TikTok: actor start $0.005, result $0.003,
# date-filter add-on $0.001 per item. Instagram hashtag: $2.60 / 1,000 results on Free (actor FAQ), no other event.
ACTORS = {
    "tiktok": {"actor": "clockworks~tiktok-scraper", "start_usd": 0.005, "per_item_usd": 0.003 + 0.001},
    "instagram": {"actor": "apify~instagram-hashtag-scraper", "start_usd": 0.0, "per_item_usd": 0.0026},
}

# Officials, institutions and media whose handle may be stored (lowercase, no @). Add only reviewed accounts.
PUBLIC_HANDLES: dict[str, frozenset[str]] = {"tiktok": frozenset(), "instagram": frozenset()}


def unlock() -> str:
    """The Apify token, or SystemExit when the connector is locked."""
    if os.environ.get("BAKOM_APIFY_ENABLED", "").strip() != "1":
        raise SystemExit("Apify terkunci: set BAKOM_APIFY_ENABLED=1 untuk menjalankannya (lihat pipeline/README.md)")
    token = os.environ.get("APIFY_TOKEN", "").strip()
    if not token:
        raise SystemExit("APIFY_TOKEN tidak diset (jalankan lewat pipeline/run-with-keys.sh)")
    return token


def hmac_key_ok() -> bool:
    """Whether CITIZEN_HMAC_KEY is usable (a real run refuses without it, before calling Apify)."""
    try:
        check_key(env("CITIZEN_HMAC_KEY"))
    except RuntimeError:
        return False
    return True


def check_max_items(n: int) -> None:
    if not 1 <= n <= MAX_ITEMS:
        raise SystemExit(f"--max-items harus 1..{MAX_ITEMS}")


def estimate_usd(platform: str, max_items: int) -> float:
    a = ACTORS[platform]
    return round(a["start_usd"] + max_items * a["per_item_usd"], 3)


def queries(issue_keys: list[str], max_items: int) -> tuple[list[tuple[str, str]], int]:
    """(issue key, its first keyword) per active issue, at most max_items of them, and results per query, so
    queries x per query <= max_items."""
    qs = [(k, ISSUES[k]["keywords"][0]) for k in issue_keys if k in ISSUES][:max_items]
    if not qs:
        raise RuntimeError("tidak ada isu aktif dengan kata kunci")
    return qs, max_items // len(qs)


def build_input(platform: str, issue_keys: list[str], max_items: int, since: timedelta) -> dict:
    qs, per = queries(issue_keys, max_items)
    if platform == "tiktok":
        return {
            "searchQueries": [kw for _, kw in qs],
            "resultsPerPage": per,
            # Days back, 1 = today only (actor docs); +1 covers the window's first calendar day.
            "oldestPostDateUnified": str(math.ceil(since.total_seconds() / 86400) + 1),
            "shouldDownloadVideos": False,
            "shouldDownloadCovers": False,
            "shouldDownloadSlideshowImages": False,
            "downloadSubtitlesOptions": "NEVER_DOWNLOAD_SUBTITLES",
        }
    # Instagram hashtags have no spaces or punctuation; this actor has no date filter (window applied in map_item).
    return {"hashtags": ["".join(ch for ch in kw if ch.isalnum()) for _, kw in qs], "resultsType": "posts",
            "resultsLimit": per, "keywordSearch": False}


def plan(platform: str, issue_keys: list[str], max_items: int, since: timedelta, now: datetime) -> dict:
    """What a run would send and cost; printed by --dry-run, recorded in pipeline_runs.meta."""
    return {"platform": platform, "actor": ACTORS[platform]["actor"], "max_items": max_items,
            "window": {"since": str(since), "from": (now - since).isoformat(), "to": now.isoformat()},
            "input": build_input(platform, issue_keys, max_items, since),
            "estimated_usd": estimate_usd(platform, max_items),
            "price_basis": "Apify Store Free-plan rate (batas atas); paket berbayar lebih murah"}


def _call(http: httpx.Client, method: str, path: str, token: str, **kw) -> dict | list:
    """One Apify API call. Errors carry the status and the API's body, never the request (token in a header)."""
    try:
        r = http.request(method, f"{API}{path}", headers={"Authorization": f"Bearer {token}"}, timeout=90, **kw)
    except httpx.HTTPError as exc:
        raise RuntimeError(f"Apify tidak terjangkau: {type(exc).__name__}") from None
    if r.status_code >= 300:
        raise RuntimeError(f"Apify menjawab {r.status_code}: {r.text[:200]}")
    return r.json()


def fetch(http: httpx.Client, platform: str, payload: dict, max_items: int, token: str,
          clock=time.monotonic) -> tuple[dict, list[dict]]:
    """Start the run (capped by maxItems and maxTotalChargeUsd), wait for it, return (run, dataset items)."""
    actor = ACTORS[platform]["actor"]
    params = {"maxItems": max_items, "maxTotalChargeUsd": estimate_usd(platform, max_items), "waitForFinish": 60}
    run = _call(http, "POST", f"/acts/{actor}/runs", token, params=params, json=payload)["data"]
    deadline = clock() + POLL_DEADLINE_S
    while run["status"] not in TERMINAL:
        if clock() > deadline:
            raise RuntimeError(f"run Apify {run['id']} belum selesai setelah {POLL_DEADLINE_S // 60} menit")
        run = _call(http, "GET", f"/actor-runs/{run['id']}", token, params={"waitForFinish": 60})["data"]
    # A failed or aborted run may still have written (and charged) items: keep them.
    items = _call(http, "GET", f"/datasets/{run['defaultDatasetId']}/items", token,
                  params={"clean": "true", "format": "json", "limit": max_items})
    return run, items


# Data minimisation: the raw file keeps only the fields the mapping reads (no avatars, user ids, bios, music,
# comments or tagged users), then handles are pseudonymised.
RAW_FIELDS = {
    "tiktok": ("id", "text", "createTime", "createTimeISO", "webVideoUrl", "diggCount", "shareCount", "playCount",
               "commentCount", "collectCount"),
    "instagram": ("id", "shortCode", "url", "caption", "timestamp", "ownerUsername", "likesCount", "commentsCount",
                  "sharesCount", "videoViewCount", "videoPlayCount", "hashtags", "type", "productType"),
}


def raw_record(platform: str, item: dict) -> dict:
    rec = {f: item[f] for f in RAW_FIELDS[platform] if f in item}
    if platform == "tiktok":
        meta = item.get("authorMeta") or {}
        rec["authorMeta"] = {"name": meta.get("name"), "verified": bool(meta.get("verified"))}
        rec["hashtags"] = [h.get("name") for h in item.get("hashtags") or [] if isinstance(h, dict)]
    return rec


def persist(platform: str, run_id: str, items: list[dict], fetched_at: datetime, key: str,
            raw_dir: Path = RAW_DIR) -> Path:
    """Write the run's items, minimised and pseudonymised, to data/raw/apify/<platform>/<WIB date>_<run id>.jsonl."""
    path = raw_dir / "apify" / platform / f"{wib_date(fetched_at)}_{run_id}.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    stamp = fetched_at.isoformat()
    with path.open("w", encoding="utf-8") as fh:
        for item in items:
            author = _author(platform, item)
            public = PUBLIC_HANDLES[platform] | ({author[0].lower()} if author and author[1] else set())
            rec = scrub_citizen(raw_record(platform, item), key, public_handles=frozenset(public))
            fh.write(json.dumps({"fetched_at": stamp, **rec}, ensure_ascii=False, default=str) + "\n")
    return path


def _author(platform: str, item: dict) -> tuple[str, bool] | None:
    """(handle, verified) of the post's author."""
    if platform == "tiktok":
        meta = item.get("authorMeta") or {}
        handle, verified = meta.get("name"), bool(meta.get("verified"))
    else:
        handle, verified = item.get("ownerUsername"), False  # the hashtag actor has no verified flag
    handle = (handle or "").strip().lstrip("@")
    return (handle, verified) if handle else None


def _count(value) -> int | None:
    """Metric as int; Instagram reports -1 for hidden like counts."""
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    return n if n >= 0 else None


def _published(platform: str, item: dict) -> datetime | None:
    raw = (item.get("createTimeISO") or item.get("createTime")) if platform == "tiktok" else item.get("timestamp")
    if isinstance(raw, (int, float)):
        return datetime.fromtimestamp(raw, timezone.utc)
    try:
        ts = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except ValueError:
        return None
    return ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)


def map_item(platform: str, item: dict, key: str, keys: set[str], start: datetime, provenance: dict) -> dict | None:
    """One social_posts row, or None (no id/author, or published before the window start)."""
    author = _author(platform, item)
    post_id = str(item.get("id") or "").strip()
    published = _published(platform, item)
    if not author or not post_id or published is None or published < start:
        return None
    handle, verified = author
    public = verified or handle.lower() in PUBLIC_HANDLES[platform]
    if platform == "tiktok":
        raw_text, tags = item.get("text"), [h.get("name") for h in item.get("hashtags") or [] if isinstance(h, dict)]
        url = item.get("webVideoUrl") if public else f"https://www.tiktok.com/embed/v2/{post_id}"
        likes, comments, shares, views = (item.get(f) for f in ("diggCount", "commentCount", "shareCount", "playCount"))
    else:
        raw_text, tags = item.get("caption"), [h for h in item.get("hashtags") or [] if isinstance(h, str)]
        url = f"https://www.instagram.com/p/{item['shortCode']}/" if item.get("shortCode") else None
        likes, comments, shares = item.get("likesCount"), item.get("commentsCount"), item.get("sharesCount")
        views = item.get("videoViewCount") or item.get("videoPlayCount")
    text = clean_text(raw_text, TEXT_CHARS) or None
    tags = sorted({t.strip().lstrip("#").lower() for t in tags if t and t.strip()})
    hits = match_issues(f"{text or ''} {' '.join('#' + t for t in tags)}", keys)
    return {
        "platform": platform, "external_id": post_id, "url": url, "text": text,
        "author_hash": pseudonymise(handle, key), "author_handle": handle if public else None,
        "author_verified": verified, "published_at": published,
        "likes": _count(likes), "comments": _count(comments), "shares": _count(shares), "views": _count(views),
        "issue_key": hits[0] if hits else None, "hashtags": tags, "provenance": provenance,
    }


def upsert(con: psycopg.Connection, rows: list[dict]) -> int:
    """Insert new posts; for a post seen before refresh its metrics and provenance. Returns new rows."""
    inserted = 0
    with con.transaction():
        for r in rows:
            got = con.execute(
                """insert into social_posts (platform, external_id, url, text, author_hash, author_handle,
                     author_verified, published_at, likes, comments, shares, views, issue_key, hashtags, provenance)
                   values (%(platform)s, %(external_id)s, %(url)s, %(text)s, %(author_hash)s, %(author_handle)s,
                     %(author_verified)s, %(published_at)s, %(likes)s, %(comments)s, %(shares)s, %(views)s,
                     %(issue_key)s, %(hashtags)s, %(provenance)s)
                   on conflict (platform, external_id) do update set likes = excluded.likes,
                     comments = excluded.comments, shares = excluded.shares, views = excluded.views,
                     provenance = excluded.provenance
                   returning (xmax = 0) as inserted""",
                {**r, "provenance": Jsonb(r["provenance"])},
            ).fetchone()
            inserted += bool(got and got["inserted"])
    return inserted


def run(con: psycopg.Connection, platform: str, issue_keys: list[str], max_items: int, since: timedelta,
        token: str, http: httpx.Client | None = None, raw_dir: Path = RAW_DIR) -> dict:
    """One capped Apify pull -> raw file -> social_posts. Records source_status `apify:<platform>`."""
    source = f"apify:{platform}"
    key = env("CITIZEN_HMAC_KEY")
    check_key(key)  # before paying for a run whose authors could not be pseudonymised
    now = now_utc()
    try:
        payload = build_input(platform, issue_keys, max_items, since)
        apify_run, items = fetch(http or httpx.Client(), platform, payload, max_items, token)
        fetched = now_utc()
        path = persist(platform, apify_run["id"], items, fetched, key, raw_dir)
        prov = {"actor": ACTORS[platform]["actor"], "apify_run_id": apify_run["id"], "fetched_at": fetched.isoformat()}
        mapped = [map_item(platform, i, key, set(issue_keys), now - since, prov) for i in items]
        rows = list({(r["platform"], r["external_id"]): r for r in mapped if r}.values())
        inserted = upsert(con, rows)
        if apify_run["status"] != "SUCCEEDED":  # its paid items are stored above; the run still counts as failed
            raise RuntimeError(f"run Apify {apify_run['id']} berakhir {apify_run['status']}; "
                               f"{inserted} unggahan baru tetap disimpan")
    except Exception as exc:
        db.source_error(con, source, f"{type(exc).__name__}: {exc}")
        raise
    day_ago = now - timedelta(hours=24)
    db.source_ok(con, source, sum(r["published_at"] >= day_ago for r in rows))
    log.info("apify %s: %s item, %s dalam jendela, %s baru", platform, len(items), len(rows), inserted)
    return {"rows_in": len(items), "rows_out": inserted, "in_window": len(rows), "apify_run_id": apify_run["id"],
            "apify_status": apify_run["status"], "raw_file": path.name, "estimated_usd": estimate_usd(platform, max_items)}

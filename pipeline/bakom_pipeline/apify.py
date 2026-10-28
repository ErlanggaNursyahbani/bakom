"""Apify social connector: TikTok (clockworks/tiktok-scraper), Instagram (apify/instagram-hashtag-scraper),
X (apidojo/twitter-scraper-lite), Facebook Pages (apify/facebook-posts-scraper), YouTube (streamers/youtube-scraper)
and Threads (webdata_labs/threads-scraper).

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
media). Captions lose @mentions, e-mails and phone numbers (normalize.clean_text). A citizen's link never
carries a handle: TikTok /embed/v2/<id>, X /i/web/status/<id>, Threads /t/<code>, YouTube watch?v=<id>,
Instagram /p/<code>; Facebook has no handle-free form, so a citizen's Facebook link is dropped.
"""
import json
import logging
import os
import re
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse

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
# Read 2026-10-23 from the actor pages (apify.com/<actor> README, FAQ and pricing section):
# - Facebook (apify.com/apify/facebook-posts-scraper): $5 / 1,000 posts + $2 / 1,000 for the date filter (README).
# - YouTube (apify.com/streamers/youtube-scraper): $0.004 per video on the Free plan (FAQ).
# - Threads (apify.com/webdata_labs/threads-scraper): $3.00 / 1,000 post results on the Free tier, no start event.
# - X (apify.com/apidojo/twitter-scraper-lite): $0.016 per search query + a per-tweet price set by the number of
#   queries in the run (X_ITEM_TIERS). These are the listed paid-plan rates: on the Free plan the actor runs in demo
#   mode only (5 runs a month, 10 items each), so X needs a paid Apify plan.
ACTORS = {
    "tiktok": {"actor": "clockworks~tiktok-scraper", "start_usd": 0.005, "per_item_usd": 0.003 + 0.001},
    "instagram": {"actor": "apify~instagram-hashtag-scraper", "start_usd": 0.0, "per_item_usd": 0.0026},
    "x": {"actor": "apidojo~twitter-scraper-lite", "start_usd": 0.0, "per_query_usd": 0.016, "per_item_usd": None},
    "facebook": {"actor": "apify~facebook-posts-scraper", "start_usd": 0.0, "per_item_usd": 0.005 + 0.002},
    "youtube": {"actor": "streamers~youtube-scraper", "start_usd": 0.0, "per_item_usd": 0.004},
    "threads": {"actor": "webdata_labs~threads-scraper", "start_usd": 0.0, "per_item_usd": 0.003},
}
X_ITEM_TIERS = ((5, 0.0004), (10, 0.0008), (30, 0.0012), (100, 0.0016))  # (max queries in the run, $ per tweet)
X_ITEM_TOP_USD = 0.002  # more than 100 queries
MIN_CHARGE_CAP_USD = 0.50  # Apify refuses a run whose maxTotalChargeUsd is lower (max-total-charge-usd-below-minimum)
THREADS_MAX_QUERIES = 20  # the actor fails a run with more search keywords

# Officials, institutions and media whose handle may be stored (lowercase, no @). Add only reviewed accounts.
PUBLIC_HANDLES: dict[str, frozenset[str]] = {p: frozenset() for p in ACTORS}
# Public Facebook Pages to read (full URLs). The Facebook actor reads Pages, it cannot search posts by keyword,
# so this list decides what Facebook covers; every Page here is a reviewed public account and keeps its name.
# Empty until Bakom reviews a list: `apify --platform facebook` refuses until then.
FACEBOOK_PAGES: tuple[str, ...] = ()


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


def estimate_usd(platform: str, max_items: int, n_queries: int = 1) -> float:
    a = ACTORS[platform]
    per_item = a["per_item_usd"]
    if platform == "x":
        per_item = next((usd for upto, usd in X_ITEM_TIERS if n_queries <= upto), X_ITEM_TOP_USD)
    return round(a["start_usd"] + n_queries * a.get("per_query_usd", 0.0) + max_items * per_item, 3)


def n_queries(payload: dict) -> int:
    """Queries (or Pages) a run input asks for: the unit of X's per-query price."""
    for field in ("searchTerms", "searchQueries", "hashtags", "startUrls"):
        if payload.get(field):
            return len(payload[field])
    return 1


def queries(issue_keys: list[str], max_items: int, cap: int | None = None) -> tuple[list[tuple[str, str]], int]:
    """(issue key, its first keyword) per active issue, at most max_items (and cap) of them, and results per
    query, so queries x per query <= max_items."""
    qs = [(k, ISSUES[k]["keywords"][0]) for k in issue_keys if k in ISSUES][:min(max_items, cap or max_items)]
    if not qs:
        raise RuntimeError("tidak ada isu aktif dengan kata kunci")
    return qs, max_items // len(qs)


def _youtube_date_filter(since: timedelta) -> str:
    """YouTube search's upload-date filter: the narrowest one that still covers the window."""
    hours = since.total_seconds() / 3600
    for value, upto in (("hour", 1), ("today", 24), ("week", 24 * 7), ("month", 24 * 31)):
        if hours <= upto:
            return value
    return "year"


def build_input(platform: str, issue_keys: list[str], max_items: int, since: timedelta,
                now: datetime | None = None) -> dict:
    now = now or now_utc()
    start = now - since
    if platform == "facebook":
        if not FACEBOOK_PAGES:
            raise SystemExit("FACEBOOK_PAGES kosong: isi daftar Page publik yang sudah ditinjau di apify.py dulu")
        return {"startUrls": [{"url": u} for u in FACEBOOK_PAGES],
                "resultsLimit": max(1, max_items // len(FACEBOOK_PAGES)),
                "onlyPostsNewerThan": start.date().isoformat(), "captionText": False}
    qs, per = queries(issue_keys, max_items, THREADS_MAX_QUERIES if platform == "threads" else None)
    kws = [kw for _, kw in qs]
    if platform == "x":
        # Advanced-search dates (UTC days, until: exclusive), as the actor README recommends over start/end.
        until = (now + timedelta(days=1)).date()
        return {"searchTerms": [f'"{kw}" since:{start.date()} until:{until}' for kw in kws], "sort": "Latest",
                "maxItems": max_items}
    if platform == "youtube":  # regular videos only; Shorts and streams off
        return {"searchQueries": kws, "maxResults": per, "maxResultsShorts": 0, "maxResultStreams": 0,
                "dateFilter": _youtube_date_filter(since)}
    if platform == "threads":  # keyword search returns about 20 posts per query whatever maxPosts says
        return {"mode": "search", "searchQueries": kws, "maxPosts": per, "postedAfter": start.isoformat()}
    if platform == "tiktok":
        return {
            "searchQueries": kws,
            "resultsPerPage": per,
            # The actor validates this as a date (YYYY-MM-DD[THH:MM...]); a day count is rejected with 400.
            "oldestPostDateUnified": start.date().isoformat(),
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
    payload = build_input(platform, issue_keys, max_items, since, now)
    return {"platform": platform, "actor": ACTORS[platform]["actor"], "max_items": max_items,
            "window": {"since": str(since), "from": (now - since).isoformat(), "to": now.isoformat()},
            "input": payload,
            "estimated_usd": estimate_usd(platform, max_items, n_queries(payload)),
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
          clock=time.monotonic, actor: str | None = None, cap_usd: float | None = None) -> tuple[dict, list[dict]]:
    """Start the run (capped by maxItems and maxTotalChargeUsd), wait for it, return (run, dataset items).
    `actor` and `cap_usd` override the post actor and its estimate (comments.py)."""
    actor = actor or ACTORS[platform]["actor"]
    if cap_usd is None:
        cap_usd = max(MIN_CHARGE_CAP_USD, estimate_usd(platform, max_items, n_queries(payload)))
    params = {"maxItems": max_items, "maxTotalChargeUsd": cap_usd, "waitForFinish": 60}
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
    # No post URLs for X, Facebook and Threads: theirs carry the author's handle (rebuilt from the id when mapping).
    "x": ("id", "text", "createdAt", "lang", "likeCount", "replyCount", "retweetCount", "quoteCount", "viewCount",
          "isReply", "isRetweet", "isQuote"),
    "facebook": ("postId", "text", "time", "timestamp", "likes", "comments", "shares", "viewsCount",
                 "topReactionsCount"),
    "youtube": ("id", "title", "text", "url", "date", "duration", "viewCount", "likes", "commentsCount", "hashtags"),
    "threads": ("postId", "code", "text", "date", "likeCount", "replyCount", "repostCount", "quoteCount", "hashtags",
                "mediaType"),
}


def raw_record(platform: str, item: dict) -> dict:
    rec = {f: item[f] for f in RAW_FIELDS[platform] if f in item}
    if platform == "tiktok":
        rec["hashtags"] = [h.get("name") for h in item.get("hashtags") or [] if isinstance(h, dict)]
    if platform != "instagram":  # the author as (handle, verified) only: no display name, avatar, id or bio
        handle, verified = _author(platform, item) or (None, False)
        rec["authorMeta"] = {"name": handle, "verified": verified}
    return rec


def _public_handles(platform: str) -> frozenset[str]:
    """Reviewed public accounts for a platform; for Facebook also every Page in FACEBOOK_PAGES (by URL slug)."""
    if platform != "facebook":
        return PUBLIC_HANDLES[platform]
    return PUBLIC_HANDLES[platform] | {urlparse(u).path.strip("/").split("/")[0].lower() for u in FACEBOOK_PAGES}


def persist(platform: str, run_id: str, items: list[dict], fetched_at: datetime, key: str,
            raw_dir: Path = RAW_DIR) -> Path:
    """Write the run's items, minimised and pseudonymised, to data/raw/apify/<platform>/<WIB date>_<run id>.jsonl."""
    path = raw_dir / "apify" / platform / f"{wib_date(fetched_at)}_{run_id}.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    stamp = fetched_at.isoformat()
    with path.open("w", encoding="utf-8") as fh:
        for item in items:
            author = _author(platform, item)
            public = _public_handles(platform) | ({author[0].lower()} if author and author[1] else set())
            rec = scrub_citizen(raw_record(platform, item), key, public_handles=frozenset(public))
            fh.write(json.dumps({"fetched_at": stamp, **rec}, ensure_ascii=False, default=str) + "\n")
    return path


def _author(platform: str, item: dict) -> tuple[str, bool] | None:
    """(handle, verified) of the post's author."""
    if platform == "tiktok":
        meta = item.get("authorMeta") or {}
        handle, verified = meta.get("name"), bool(meta.get("verified"))
    elif platform == "x":
        # A blue check is bought, so only legacy, business (gold) and government (grey) checks count as verified.
        a = item.get("author") or {}
        handle = a.get("userName")
        verified = bool(a.get("isVerified")) or str(a.get("verifiedType") or "").lower() in {"business", "government"}
    elif platform == "facebook":  # Page slug (pageName), else the numeric id; the actor has no verified flag
        handle, verified = item.get("pageName") or (item.get("user") or {}).get("id"), False
    elif platform == "youtube":  # @handle or channel id from the channel URL, never the display name
        url = urlparse(item.get("channelUrl") or "").path.rstrip("/")
        handle, verified = url.rsplit("/", 1)[-1] or None, bool(item.get("isChannelVerified"))
    elif platform == "threads":
        handle, verified = item.get("username"), bool(item.get("isVerified"))
    else:
        handle, verified = item.get("ownerUsername"), False  # the hashtag actor has no verified flag
    handle = str(handle or "").strip().lstrip("@")
    return (handle, verified) if handle else None


def _count(value) -> int | None:
    """Metric as int; Instagram reports -1 for hidden like counts."""
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    return n if n >= 0 else None


PUBLISHED_FIELDS = {"tiktok": ("createTimeISO", "createTime"), "instagram": ("timestamp",), "x": ("createdAt",),
                    "facebook": ("timestamp", "time"), "youtube": ("date",), "threads": ("date",)}


def _published(platform: str, item: dict) -> datetime | None:
    raw = next((item[f] for f in PUBLISHED_FIELDS[platform] if item.get(f)), None)
    if isinstance(raw, (int, float)):
        return datetime.fromtimestamp(raw, UTC)
    try:
        ts = datetime.fromisoformat(str(raw))
    except ValueError:
        try:  # X: "Thu Oct 22 03:00:00 +0000 2026"
            return datetime.strptime(str(raw), "%a %b %d %H:%M:%S %z %Y")
        except ValueError:
            return None
    return ts if ts.tzinfo else ts.replace(tzinfo=UTC)


_HASHTAG = re.compile(r"#(\w+)")


def _fields(platform: str, item: dict, post_id: str, public: bool) -> tuple:
    """(text, hashtags, url, likes, comments, shares, views) in the platform's own fields. The URL never carries a
    citizen's handle."""
    if platform == "tiktok":
        url = item.get("webVideoUrl") if public else f"https://www.tiktok.com/embed/v2/{post_id}"
        return (item.get("text"), [h.get("name") for h in item.get("hashtags") or [] if isinstance(h, dict)], url,
                *(item.get(f) for f in ("diggCount", "commentCount", "shareCount", "playCount")))
    if platform == "instagram":
        url = f"https://www.instagram.com/p/{item['shortCode']}/" if item.get("shortCode") else None
        return (item.get("caption"), [h for h in item.get("hashtags") or [] if isinstance(h, str)], url,
                item.get("likesCount"), item.get("commentsCount"), item.get("sharesCount"),
                item.get("videoViewCount") or item.get("videoPlayCount"))
    if platform == "x":
        text = item.get("text") or ""
        return (text, _HASHTAG.findall(text), f"https://x.com/i/web/status/{post_id}",
                *(item.get(f) for f in ("likeCount", "replyCount", "retweetCount", "viewCount")))
    if platform == "facebook":  # Facebook post URLs carry the author: kept for reviewed Pages only
        text = item.get("text") or ""
        return (text, _HASHTAG.findall(text), item.get("url") if public else None,
                *(item.get(f) for f in ("likes", "comments", "shares", "viewsCount")))
    if platform == "youtube":
        text = " ".join(t for t in (item.get("title"), item.get("text")) if t)
        tags = [h for h in item.get("hashtags") or [] if isinstance(h, str)] or _HASHTAG.findall(text)
        return (text, tags, f"https://www.youtube.com/watch?v={post_id}",
                item.get("likes"), item.get("commentsCount"), None, item.get("viewCount"))
    code = item.get("code")  # threads
    url = item.get("url") if public else (f"https://www.threads.net/t/{code}" if code else None)
    return (item.get("text"), [h for h in item.get("hashtags") or [] if isinstance(h, str)], url,
            *(item.get(f) for f in ("likeCount", "replyCount", "repostCount", "viewCount")))


def map_item(platform: str, item: dict, key: str, keys: set[str], start: datetime, provenance: dict) -> dict | None:
    """One social_posts row, or None (no id/author, or published before the window start)."""
    author = _author(platform, item)
    post_id = str(item.get("postId") or item.get("id") or "").strip()
    published = _published(platform, item)
    if not author or not post_id or published is None or published < start:
        return None
    handle, verified = author
    public = verified or handle.lower() in _public_handles(platform)
    raw_text, tags, url, likes, comments, shares, views = _fields(platform, item, post_id, public)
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
        payload = build_input(platform, issue_keys, max_items, since, now)
        apify_run, items = fetch(http or httpx.Client(), platform, payload, max_items, token)
        fetched = now_utc()
        path = persist(platform, apify_run["id"], items, fetched, key, raw_dir)
        prov = {"actor": ACTORS[platform]["actor"], "apify_run_id": apify_run["id"], "fetched_at": fetched.isoformat()}
        mapped = [map_item(platform, i, key, set(issue_keys), now - since, prov) for i in items]
        rows = list({(r["platform"], r["external_id"]): r for r in mapped if r}.values())
        con = db.alive(con)  # the paid run can take many minutes; a dropped connection must not lose its items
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
            "apify_status": apify_run["status"], "raw_file": path.name,
            "estimated_usd": estimate_usd(platform, max_items, n_queries(payload))}

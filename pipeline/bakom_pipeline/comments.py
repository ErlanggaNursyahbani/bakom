"""PRS comment collector: comments on the top social posts per issue, pulled through Apify into `social_comments`.

OFF by default. `cli comments` reads settings 'prs_comments' (db/migrations/026; DEFAULTS below when the row is
missing) and, while `enabled` is false, logs "PRS komentar nonaktif" and exits 0 without any HTTP. A real run also
needs the Apify lock of apify.py (BAKOM_APIFY_ENABLED=1 + APIFY_TOKEN) and CITIZEN_HMAC_KEY. `--dry-run` only reads
the DB and prints the plan: posts, comments per platform and the estimated cost.

Plan (handover-laporan-v2.md item 3): the social_posts of the last WINDOW_H hours with an active issue, ranked per
issue by their comment count (then likes + shares); per_issue comments are spread over them in rank order, at most
per_post each and never more than the post says it has. Posts whose comments were pulled in the last REPULL_H hours
are skipped. One Apify run per platform (split at the actor's posts per run) with one per-post limit, the largest
allocation in it, so an issue's last post may bring up to per_post - 1 comments over per_issue. Each run is capped
server-side by maxTotalChargeUsd = its estimate (every post at the limit or at its own comment count + 25 %, at least
the actor's minimum charge); before each run the day's committed spend (pipeline_runs flow 'comments',
meta.committed_usd per WIB day: a finished run's charge, else its cap) plus the run's cap must stay within
max_usd_day, else the collector stops there.

Comments are stored raw (no dedup, per-account cap or template filter): the reference's cleaning rules (max 3 per
account, max 20 per post, template "B" and irrelevant "I" dropped) apply at label / score time. Privacy as in
apify.py: author_hash = HMAC(CITIZEN_HMAC_KEY, handle), never the handle; text loses @mentions, e-mails and phone
numbers; the raw file data/raw/apify/comments-<platform>/<WIB date>_<run id>.jsonl is minimised and pseudonymised
and pruned after 7 days like the post files.

Actors and Bronze-plan prices, read 2026-10-28 from the public actor metadata (api.apify.com/v2/acts/<id>, its
pricingInfos and the default build's input / dataset schema):
- TikTok  clockworks~tiktok-comments-scraper: $0.001 per comment (Free $0.00125). Input postURLs, commentsPerPost,
  maxRepliesPerComment. Our citizen TikTok links are /embed/v2/<id> (no handle), so the video URL is rebuilt as
  TIKTOK_VIDEO_URL; that this form is accepted is NOT verified (TikTok resolves /@<any>/video/<id> on the web).
- Instagram apify~instagram-comment-scraper: $0.0023 per comment (Free $0.0026), min charge $0.0026. Input
  directUrls, resultsLimit (per post).
- YouTube streamers~youtube-comments-scraper: $0.0015 per comment (Free $0.002), min charge $0.50. Input startUrls,
  maxComments (per video), sortCommentsBy. Output has only a relative time ("3 days ago"): published_at is approximate.
- Threads futurizerush~threads-replies-scraper: $0.0025 per dataset item + $0.005 per run (Free $0.02). Input
  post_urls (max 20), max_replies (10..300 per post). Each post also yields one original_post row, which is paid.
- X apidojo~twitter-scraper-lite: one search query `conversation_id:<id>` per post at $0.016 + a per-tweet price by
  the number of queries in the run (apify.X_ITEM_TIERS), so X runs hold at most X_QUERIES_PER_RUN posts (tier 1).
  maxItems caps the whole run (no per-query cap). Needs a paid Apify plan (demo mode on Free).
- Facebook apify~facebook-comments-scraper: $0.002 per comment + $0.001 per run (no date filter, so no add-on).
  Input startUrls, resultsLimit (per post: not stated in the schema). Facebook posts are only kept for reviewed
  Pages (apify.FACEBOOK_PAGES, empty), so it is not in the default platforms.
"""
import json
import logging
import math
import re
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import psycopg
from psycopg.types.json import Jsonb

from . import apify, db
from .config import RAW_DIR, WIB, env, now_utc, wib_date
from .normalize import clean_text
from .privacy import check_key, pseudonymise, scrub_citizen

log = logging.getLogger(__name__)

SETTINGS_KEY = "prs_comments"
DEFAULTS = {"enabled": False, "per_issue": 200, "per_post": 20, "per_account": 3, "max_usd_day": 8,
            "platforms": ["tiktok", "youtube", "threads", "x", "instagram"]}
WINDOW_H = 48       # posts published in the last 48 h
REPULL_H = 20       # a post whose comments were pulled this recently is skipped
TEXT_CHARS = 1000
MAX_POSTS_PER_RUN = 100
X_QUERIES_PER_RUN = 5  # X's cheapest per-tweet tier (<= 5 queries)
TIKTOK_VIDEO_URL = "https://www.tiktok.com/@_/video/{id}"
COUNT_SLACK = 1.25  # a post's comment count was read up to WINDOW_H ago; it may have grown since

ACTORS = {
    "tiktok": {"actor": "clockworks~tiktok-comments-scraper", "start_usd": 0.0, "per_item_usd": 0.001,
               "min_cap_usd": 0.0},
    "instagram": {"actor": "apify~instagram-comment-scraper", "start_usd": 0.0, "per_item_usd": 0.0023,
                  "min_cap_usd": 0.0026},
    "youtube": {"actor": "streamers~youtube-comments-scraper", "start_usd": 0.0, "per_item_usd": 0.0015,
                "min_cap_usd": 0.5},
    "threads": {"actor": "futurizerush~threads-replies-scraper", "start_usd": 0.005, "per_item_usd": 0.0025,
                "min_cap_usd": 0.005, "max_posts": 20, "min_per_post": 10, "extra_per_post": 1},
    "x": {"actor": "apidojo~twitter-scraper-lite", "start_usd": 0.0, "per_query_usd": 0.016, "per_item_usd": None,
          "min_cap_usd": 0.02, "max_posts": X_QUERIES_PER_RUN, "extra_per_post": 1},  # the root tweet may come back
    "facebook": {"actor": "apify~facebook-comments-scraper", "start_usd": 0.001, "per_item_usd": 0.002,
                 "min_cap_usd": 0.0017},
}


def load_settings(con: psycopg.Connection) -> dict:
    """settings 'prs_comments' merged over DEFAULTS; DEFAULTS (off) when the row or the table is missing."""
    try:
        with con.transaction():
            row = con.execute("select value from settings where key = %s", (SETTINGS_KEY,)).fetchone()
    except psycopg.errors.UndefinedTable:
        row = None
    out = {**DEFAULTS, **((row or {}).get("value") or {})}
    out["enabled"] = out.get("enabled") is True
    out["platforms"] = [p for p in out.get("platforms") or [] if p in ACTORS]
    for k in ("per_issue", "per_post", "per_account"):
        out[k] = max(0, int(out[k]))
    out["max_usd_day"] = max(0.0, float(out["max_usd_day"]))
    return out


# ------------------------------------------------------------------------------------------------- plan


def candidates(con: psycopg.Connection, as_of: datetime, platforms: list[str]) -> list[dict]:
    """Posts of the window with an active issue, best first within each issue (comments, then likes + shares)."""
    seen = con.execute("select to_regclass('social_comments') is not null as ok").fetchone()["ok"]
    skip = ("and not exists (select 1 from social_comments c where c.post_id = p.id"
            " and c.created_at > %(repull)s)") if seen else ""
    # Only the constant `skip` clause is interpolated; values are bound parameters.
    return con.execute(  # nosemgrep: python.sqlalchemy.security.sqlalchemy-execute-raw-query.sqlalchemy-execute-raw-query
        f"""select p.id, p.platform, p.external_id, p.url, p.issue_key, p.author_hash, p.comments,
                   coalesce(p.likes, 0) + coalesce(p.shares, 0) as interactions, p.published_at
            from social_posts p join issues i on i.key = p.issue_key and i.active
            where p.published_at > %(start)s and p.published_at <= %(end)s and p.platform = any(%(platforms)s)
              and coalesce(p.comments, 1) > 0 {skip}
            order by p.issue_key, p.comments desc nulls last, interactions desc, p.id""",
        {"start": as_of - timedelta(hours=WINDOW_H), "end": as_of, "platforms": platforms,
         "repull": now_utc() - timedelta(hours=REPULL_H)}).fetchall()


def target(platform: str, post: dict) -> str | None:
    """What the actor is given for a post: its URL (X: the conversation query), or None when there is none."""
    ext, url = post["external_id"], post.get("url") or ""
    if platform == "tiktok":
        return url if "/video/" in url else TIKTOK_VIDEO_URL.format(id=ext)
    if platform == "youtube":
        return f"https://www.youtube.com/watch?v={ext}"
    if platform == "x":
        return f"conversation_id:{ext}"
    return url or None  # instagram /p/<code>/, threads /t/<code> or the public URL, facebook reviewed Pages only


def allocate(posts: list[dict], cfg: dict) -> list[dict]:
    """per_issue comments over the ranked posts of each issue: at most per_post each, never more than the post's own
    comment count. Posts the actor cannot be pointed at are skipped."""
    left: dict[str, int] = {}
    out = []
    for p in posts:
        rem = left.setdefault(p["issue_key"], cfg["per_issue"])
        tgt = target(p["platform"], p)
        n = min(cfg["per_post"], rem, cfg["per_post"] if p["comments"] is None else int(p["comments"]))
        if n <= 0 or tgt is None:
            continue
        left[p["issue_key"]] = rem - n
        out.append({**p, "n": n, "target": tgt})
    return out


def items_for(platform: str, n: int) -> int:
    """Dataset items a post returning n comments produces (and is charged for)."""
    return n + ACTORS[platform].get("extra_per_post", 0)


def limit_of(posts: list[dict]) -> int:
    """The run's per-post limit: one value per run, the largest allocation in it."""
    return max(p["n"] for p in posts)


def expected(platform: str, post: dict, limit: int) -> int:
    """Upper bound of the comments a post returns at the run's per-post limit: its own count (plus COUNT_SLACK for
    comments added since the post was pulled) when known. X has no per-post limit: maxItems caps its allocation."""
    if platform == "x":
        return post["n"]
    limit = max(limit, ACTORS[platform].get("min_per_post", 0))  # Threads asks for at least 10
    return limit if post["comments"] is None else min(limit, math.ceil(int(post["comments"]) * COUNT_SLACK))


def charge_usd(platform: str, n_posts: int, n_items: int) -> float:
    """What Apify charges a run over n_posts posts that wrote n_items dataset items."""
    a = ACTORS[platform]
    per_item = a["per_item_usd"]
    if platform == "x":
        per_item = next((usd for upto, usd in apify.X_ITEM_TIERS if n_posts <= upto), apify.X_ITEM_TOP_USD)
    return round(a["start_usd"] + n_posts * a.get("per_query_usd", 0.0) + n_items * per_item, 4)


def max_items(platform: str, posts: list[dict]) -> int:
    limit = limit_of(posts)
    return sum(items_for(platform, expected(platform, p, limit)) for p in posts)


def estimate_usd(platform: str, posts: list[dict]) -> float:
    return charge_usd(platform, len(posts), max_items(platform, posts))


def build_input(platform: str, posts: list[dict]) -> dict:
    """Actor input for one run."""
    n = limit_of(posts)
    urls = [p["target"] for p in posts]
    if platform == "tiktok":
        return {"postURLs": urls, "commentsPerPost": n, "maxRepliesPerComment": 0}
    if platform == "instagram":
        return {"directUrls": urls, "resultsLimit": n, "includeNestedComments": False}
    if platform == "youtube":
        return {"startUrls": [{"url": u} for u in urls], "maxComments": n, "sortCommentsBy": "TOP_COMMENTS"}
    if platform == "threads":
        return {"post_urls": [{"url": u} for u in urls], "max_replies": min(300, max(10, n)),
                "include_nested_replies": False}
    if platform == "x":  # includeSearchTerms tags each tweet with its query, i.e. with its post
        return {"searchTerms": urls, "sort": "Latest", "maxItems": max_items("x", posts), "includeSearchTerms": True}
    return {"startUrls": [{"url": u} for u in urls], "resultsLimit": n, "includeNestedComments": False,
            "viewOption": "RANKED_UNFILTERED"}


def chunks(platform: str, posts: list[dict]) -> list[list[dict]]:
    """Posts of one platform split evenly into runs of at most the actor's posts per run (no 1-post tail run paying
    an actor's minimum charge)."""
    if not posts:
        return []
    k = math.ceil(len(posts) / ACTORS[platform].get("max_posts", MAX_POSTS_PER_RUN))
    size = math.ceil(len(posts) / k)
    return [posts[i:i + size] for i in range(0, len(posts), size)]


def spent_today(con: psycopg.Connection, now: datetime | None = None) -> float:
    """Apify spend committed today (WIB) by the comment runs started since 00.00 WIB: a finished run's charge, the cap
    of a run that failed or is still going."""
    day = (now or now_utc()).astimezone(WIB).replace(hour=0, minute=0, second=0, microsecond=0)
    row = con.execute(
        """select coalesce(sum((meta->>'committed_usd')::numeric), 0) as usd from pipeline_runs
           where flow = 'comments' and started_at >= %s""", (day,)).fetchone()
    return float(row["usd"])


def plan(con: psycopg.Connection, as_of: datetime, cfg: dict, spent: float | None = None) -> dict:
    """The runs a collection would start, their estimates and caps, and which fit in today's max_usd_day."""
    posts = allocate(candidates(con, as_of, cfg["platforms"]), cfg)
    spent = spent_today(con) if spent is None else spent
    runs, total, by_platform, over = [], spent, {}, False
    for platform in cfg["platforms"]:
        for chunk in chunks(platform, [p for p in posts if p["platform"] == platform]):
            est = estimate_usd(platform, chunk)
            cap = math.ceil(max(ACTORS[platform]["min_cap_usd"], est) * 1000) / 1000
            fits = not over and total + cap <= cfg["max_usd_day"] + 1e-9  # run() stops at the first that does not
            over = not fits
            total += cap if fits else 0
            runs.append({"platform": platform, "actor": ACTORS[platform]["actor"], "posts": chunk,
                         "comments": sum(p["n"] for p in chunk),
                         "max_items": max_items(platform, chunk), "estimated_usd": est,
                         "cap_usd": cap, "within_budget": fits, "input": build_input(platform, chunk)})
            bp = by_platform.setdefault(platform, {"posts": 0, "comments": 0, "runs": 0, "estimated_usd": 0.0})
            bp["posts"] += len(chunk)
            bp["comments"] += sum(p["n"] for p in chunk)
            bp["runs"] += 1
            bp["estimated_usd"] = round(bp["estimated_usd"] + est, 4)
    issues = {p["issue_key"] for p in posts}
    return {"as_of": as_of.isoformat(), "window_h": WINDOW_H, "settings": cfg, "issues": len(issues),
            "posts": len(posts), "comments": sum(p["n"] for p in posts), "by_platform": by_platform,
            "estimated_usd": round(sum(r["estimated_usd"] for r in runs), 4),
            "committed_usd": round(sum(r["cap_usd"] for r in runs if r["within_budget"]), 4),
            "spent_today_usd": round(spent, 4), "max_usd_day": cfg["max_usd_day"],
            "skipped_over_budget": sum(not r["within_budget"] for r in runs), "runs": runs,
            "price_basis": "Apify Store Bronze (2026-10-28); paket Free lebih mahal"}


def summary(p: dict) -> dict:
    """The plan without the post lists (what --dry-run prints and pipeline_runs keeps)."""
    return {**p, "runs": [{k: v for k, v in r.items() if k not in ("posts", "input")} | {"n_posts": len(r["posts"])}
                          for r in p["runs"]]}


# ------------------------------------------------------------------------------------------------- mapping


def _verified_x(a: dict) -> bool:  # as apify._author: a bought blue check is not verified
    return bool(a.get("isVerified")) or str(a.get("verifiedType") or "").lower() in {"business", "government"}


def _first(item: dict, *fields):
    return next((item[f] for f in fields if item.get(f) not in (None, "")), None)


_REL = re.compile(r"(\d+)\s*(second|detik|minute|menit|hour|jam|day|hari|week|minggu|month|bulan|year|tahun)",
                  re.IGNORECASE)
_REL_UNIT = {"second": 1, "detik": 1, "minute": 60, "menit": 60, "hour": 3600, "jam": 3600, "day": 86400,
             "hari": 86400, "week": 7 * 86400, "minggu": 7 * 86400, "month": 30 * 86400, "bulan": 30 * 86400,
             "year": 365 * 86400, "tahun": 365 * 86400}


def _time(raw, fetched: datetime) -> datetime | None:
    if raw in (None, ""):
        return None
    if isinstance(raw, (int, float)):
        return datetime.fromtimestamp(raw / 1000 if raw > 1e11 else raw, UTC)
    text = str(raw)
    try:
        ts = datetime.fromisoformat(text)
        return ts if ts.tzinfo else ts.replace(tzinfo=UTC)
    except ValueError:
        pass
    try:  # X: "Thu Oct 22 03:00:00 +0000 2026"
        return datetime.strptime(text, "%a %b %d %H:%M:%S %z %Y")
    except ValueError:
        pass
    if m := _REL.search(text):  # YouTube: "3 days ago" (approximate)
        return fetched - timedelta(seconds=int(m[1]) * _REL_UNIT[m[2].lower()])
    return None


def fields(platform: str, item: dict) -> dict | None:
    """The platform's comment fields as {id, text, published, likes, handle, verified, parent, post_key, owner}, or None
    for a row that is not a comment (error rows, Threads' original_post rows)."""
    if item.get("error") or item.get("errorDescription"):
        return None
    if platform == "tiktok":
        url = _first(item, "videoWebUrl", "submittedVideoUrl", "input") or ""
        m = re.search(r"/video/(\d+)", str(url))
        out = {"id": item.get("cid"), "text": item.get("text"), "published": _first(item, "createTimeISO", "createTime"),
               "likes": item.get("diggCount"), "handle": item.get("uniqueId"), "verified": False,
               "parent": item.get("repliesToId"), "post_key": m[1] if m else None}
    elif platform == "instagram":
        owner = item.get("owner") or {}
        m = re.search(r"/(?:p|reel|tv)/([^/?#]+)", str(_first(item, "postUrl", "url", "inputUrl") or ""))
        out = {"id": item.get("id"), "text": item.get("text"), "published": item.get("timestamp"),
               "likes": item.get("likesCount"), "handle": item.get("ownerUsername") or owner.get("username"),
               "verified": bool(owner.get("is_verified")), "parent": None, "post_key": m[1] if m else None}
    elif platform == "youtube":
        m = re.search(r"[?&]v=([\w-]+)", str(item.get("pageUrl") or ""))
        out = {"id": item.get("cid"), "text": item.get("comment"), "published": item.get("publishedTimeText"),
               "likes": item.get("voteCount"), "handle": item.get("author"), "verified": False,
               "parent": item.get("replyToCid"), "post_key": item.get("videoId") or (m[1] if m else None),
               "owner": bool(item.get("authorIsChannelOwner"))}
    elif platform == "threads":
        if item.get("item_type") != "reply":
            return None
        out = {"id": item.get("reply_id"), "text": item.get("text_content"),
               "published": _first(item, "created_at", "created_at_timestamp"), "likes": item.get("like_count"),
               "handle": item.get("author_username"), "verified": bool(item.get("author_is_verified")),
               "parent": None, "post_key": _first(item, "source_post_url", "post_url")}
    elif platform == "x":
        m = re.search(r"conversation_id:(\d+)", str(item.get("searchTerm") or ""))
        a = item.get("author") or {}
        out = {"id": item.get("id"), "text": item.get("text"), "published": item.get("createdAt"),
               "likes": item.get("likeCount"), "handle": a.get("userName"), "verified": _verified_x(a),
               "parent": item.get("inReplyToId"),
               "post_key": m[1] if m else (str(item["conversationId"]) if item.get("conversationId") else None)}
    else:  # facebook
        out = {"id": _first(item, "commentId", "id"), "text": item.get("text"), "published": item.get("date"),
               "likes": item.get("likesCount"), "handle": _first(item, "profileId", "profileName", "name"),
               "verified": False, "parent": item.get("replyToCommentId"),
               "post_key": _first(item, "inputUrl", "facebookUrl")}
    out["id"] = str(out["id"] or "").strip()
    out["handle"] = str(out["handle"] or "").strip().lstrip("@")
    return out if out["id"] else None


def post_keys(platform: str, posts: list[dict]) -> dict[str, dict]:
    """{the key a comment row names its post by: post} for one run."""
    out = {}
    for p in posts:
        if platform == "instagram":
            m = re.search(r"/(?:p|reel|tv)/([^/?#]+)", p["target"])
            key = m[1] if m else p["target"]
        elif platform in ("threads", "facebook"):
            key = p["target"]
        else:
            key = p["external_id"]
        out[key] = p
    return out


def _post_of(platform: str, f: dict, keys: dict[str, dict], posts: list[dict]) -> dict | None:
    if len(posts) == 1:
        return posts[0]
    post = keys.get(str(f["post_key"] or ""))
    if post is None and platform == "threads" and f["post_key"]:  # a short link is reported as the post it resolved to
        m = re.search(r"/(?:t|post)/([^/?#]+)", f["post_key"])
        post = next((p for k, p in keys.items() if m and k.rstrip("/").endswith("/" + m[1])), None)
    return post


def map_items(platform: str, items: list[dict], posts: list[dict], key: str, provenance: dict,
              fetched: datetime) -> list[dict]:
    """social_comments rows of one run (one per comment id). The X root tweet and rows of no known post are dropped."""
    keys = post_keys(platform, posts)
    public = apify.PUBLIC_HANDLES.get(platform, frozenset())
    rows = {}
    for item in items:
        f = fields(platform, item)
        if f is None:
            continue
        post = _post_of(platform, f, keys, posts)
        if post is None or (platform == "x" and f["id"] == post["external_id"]):
            continue
        author = pseudonymise(f["handle"], key) if f["handle"] else None
        rows[f["id"]] = {
            "post_id": post["id"], "platform": platform, "external_id": f["id"],
            "text": clean_text(f["text"], TEXT_CHARS) or None, "author_hash": author,
            "likes": apify._count(f["likes"]), "published_at": _time(f["published"], fetched),
            "issue_key": post["issue_key"],
            "provenance": {**provenance, "parent_id": str(f["parent"]) if f["parent"] else None,
                           "by_post_author": bool(f.get("owner")) or (author is not None and author == post["author_hash"]),
                           "author_verified": f["verified"],
                           "author_public": f["verified"] or f["handle"].lower() in public,
                           **({"published_approx": True} if platform == "youtube" else {})},
        }
    return list(rows.values())


def persist(platform: str, run_id: str, items: list[dict], fetched: datetime, key: str,
            raw_dir: Path = RAW_DIR) -> Path:
    """Minimised, pseudonymised raw file data/raw/apify/comments-<platform>/<WIB date>_<run id>.jsonl (7 days)."""
    path = raw_dir / "apify" / f"comments-{platform}" / f"{wib_date(fetched)}_{run_id}.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    public = apify.PUBLIC_HANDLES.get(platform, frozenset())
    with path.open("w", encoding="utf-8") as fh:
        for item in items:
            f = fields(platform, item)
            if f is None:
                continue
            rec = {"id": f["id"], "post": f["post_key"], "text": f["text"], "published": f["published"],
                   "likes": f["likes"], "parent": f["parent"], "author": {"name": f["handle"] or None,
                                                                          "verified": f["verified"]}}
            keep = public | ({f["handle"].lower()} if f["verified"] and f["handle"] else set())
            rec = scrub_citizen(rec, key, public_handles=frozenset(keep))
            fh.write(json.dumps({"fetched_at": fetched.isoformat(), **rec}, ensure_ascii=False, default=str) + "\n")
    return path


def upsert(con: psycopg.Connection, rows: list[dict]) -> int:
    """Insert new comments; a comment seen before gets its likes and provenance refreshed, its label kept."""
    inserted = 0
    with con.transaction():
        for r in rows:
            got = con.execute(
                """insert into social_comments (post_id, platform, external_id, text, author_hash, likes,
                     published_at, issue_key, provenance)
                   values (%(post_id)s, %(platform)s, %(external_id)s, %(text)s, %(author_hash)s, %(likes)s,
                     %(published_at)s, %(issue_key)s, %(provenance)s)
                   on conflict (platform, external_id) do update set likes = excluded.likes,
                     provenance = social_comments.provenance || excluded.provenance
                   returning (xmax = 0) as inserted""",
                {**r, "provenance": Jsonb(r["provenance"])}).fetchone()
            inserted += bool(got and got["inserted"])
    return inserted


# ------------------------------------------------------------------------------------------------- run


def collect(con: psycopg.Connection, run: dict, token: str, key: str, http: httpx.Client,
            raw_dir: Path = RAW_DIR, clock=time.monotonic) -> dict:
    """One capped Apify run -> raw file -> social_comments. Records source_status `apify:comments-<platform>`."""
    platform = run["platform"]
    source = f"apify:comments-{platform}"
    try:
        apify_run, items = apify.fetch(http, platform, run["input"], run["max_items"], token, clock=clock,
                                       actor=run["actor"], cap_usd=run["cap_usd"])
        fetched = now_utc()
        path = persist(platform, apify_run["id"], items, fetched, key, raw_dir)
        prov = {"actor": run["actor"], "apify_run_id": apify_run["id"], "fetched_at": fetched.isoformat()}
        rows = map_items(platform, items, run["posts"], key, prov, fetched)
        con = db.alive(con)
        inserted = upsert(con, rows)
        if apify_run["status"] != "SUCCEEDED":
            raise RuntimeError(f"run Apify {apify_run['id']} berakhir {apify_run['status']}; "
                               f"{inserted} komentar baru tetap disimpan")
    except Exception as exc:
        db.source_error(con, source, f"{type(exc).__name__}: {exc}")
        raise
    db.source_ok(con, source, len(rows))
    log.info("komentar %s: %s item, %s komentar, %s baru", platform, len(items), len(rows), inserted)
    # The day's spend counts what the dataset says was charged once the run is done (its cap until then).
    charged = min(run["cap_usd"], charge_usd(platform, len(run["posts"]), len(items)))
    return {"rows_in": len(items), "rows_out": inserted, "comments": len(rows), "apify_run_id": apify_run["id"],
            "apify_status": apify_run["status"], "raw_file": path.name, "committed_usd": charged}


def run(con: psycopg.Connection, p: dict, token: str, http: httpx.Client | None = None,
        raw_dir: Path = RAW_DIR, clock=time.monotonic) -> list[dict]:
    """Start the plan's runs in order, each recorded in pipeline_runs (flow 'comments', meta.committed_usd = its cap).
    Re-reads the day's spend before each run and stops at the first that would pass max_usd_day."""
    key = env("CITIZEN_HMAC_KEY")
    check_key(key)  # before paying for comments whose authors could not be pseudonymised
    http = http or httpx.Client()
    results = []
    for r in p["runs"]:
        spent = spent_today(con)
        if spent + r["cap_usd"] > p["max_usd_day"] + 1e-9:
            log.warning("komentar: batas harian $%s tercapai (terpakai $%.3f, run %s butuh $%.3f); berhenti",
                        p["max_usd_day"], spent, r["platform"], r["cap_usd"])
            results.append({"flow": "comments", "status": "skipped", "platform": r["platform"],
                            "reason": "max_usd_day", "spent_today_usd": round(spent, 4)})
            break
        meta = {"platform": r["platform"], "actor": r["actor"], "posts": len(r["posts"]), "comments": r["comments"],
                "max_items": r["max_items"], "estimated_usd": r["estimated_usd"], "committed_usd": r["cap_usd"],
                "as_of": p["as_of"]}
        results.append({"platform": r["platform"], **db.track(
            con, "comments", meta, lambda r=r: collect(con, r, token, key, http, raw_dir, clock))})
    return results

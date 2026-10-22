"""Public RSS feeds of Indonesian national outlets.

Every URL below answered with a fresh, parseable feed on 21 Oct 2026. Checked and
dropped (dead, 403/404/410 or not updated for days): Kompas (all variants), Bisnis
(403), The Jakarta Post, Jakarta Globe (410), Suara, Merdeka, Tirto, IDN Times,
Beritasatu, Kompas TV, Jawa Pos, Pikiran Rakyat, Medcom, Metro TV, Gatra, Inilah,
Rakyat Merdeka, Tempo section feeds (403 / stale; the root feed works), Antara
section feeds (stale since 15-16 Oct), VOA Indonesia (stale). GDELT still covers
most of those outlets through `sourcecountry:indonesia`.
"""
import calendar
import re
import time
from datetime import datetime, timezone

import feedparser
import httpx

from ..config import USER_AGENT
from ..normalize import article_row

# (slug, outlet name as shown in the app, url, lang)
FEEDS: list[tuple[str, str, str, str]] = [
    ("antara-terkini", "Antara", "https://www.antaranews.com/rss/terkini.xml", "id"),
    ("antara-en", "Antara English", "https://en.antaranews.com/rss/news.xml", "en"),
    ("detik-news", "Detik", "https://news.detik.com/rss", "id"),
    ("detik-finance", "Detik", "https://finance.detik.com/rss", "id"),
    ("tempo", "Tempo", "https://rss.tempo.co/", "id"),
    ("cnnindonesia-nasional", "CNN Indonesia", "https://www.cnnindonesia.com/nasional/rss", "id"),
    ("cnnindonesia-ekonomi", "CNN Indonesia", "https://www.cnnindonesia.com/ekonomi/rss", "id"),
    ("cnbcindonesia-news", "CNBC Indonesia", "https://www.cnbcindonesia.com/news/rss", "id"),
    ("cnbcindonesia-market", "CNBC Indonesia", "https://www.cnbcindonesia.com/market/rss", "id"),
    ("republika", "Republika", "https://www.republika.co.id/rss", "id"),
    ("liputan6-news", "Liputan6", "https://feed.liputan6.com/rss/news", "id"),
    ("liputan6-bisnis", "Liputan6", "https://feed.liputan6.com/rss/bisnis", "id"),
    ("kumparan", "Kumparan", "https://lapi.kumparan.com/v2.0/rss/", "id"),
    ("okezone-nasional", "Okezone", "https://sindikasi.okezone.com/index.php/rss/1/RSS2.0", "id"),
    ("okezone-terkini", "Okezone", "https://sindikasi.okezone.com/index.php/rss/0/RSS2.0", "id"),
    ("tribunnews", "Tribunnews", "https://www.tribunnews.com/rss", "id"),
    ("mediaindonesia", "Media Indonesia", "https://mediaindonesia.com/feed/all", "id"),
    ("kontan-nasional", "Kontan", "https://nasional.kontan.co.id/rss", "id"),
    ("kontan-keuangan", "Kontan", "https://keuangan.kontan.co.id/rss", "id"),
    ("sindonews-nasional", "Sindonews", "https://nasional.sindonews.com/rss", "id"),
    ("sindonews", "Sindonews", "https://www.sindonews.com/feed", "id"),
    ("viva", "Viva", "https://www.viva.co.id/get/all", "id"),
    ("jpnn", "JPNN", "https://www.jpnn.com/index.php?mib=rss", "id"),
    ("inews", "iNews", "https://www.inews.id/feed", "id"),
    ("katadata", "Katadata", "https://katadata.co.id/rss", "id"),
    ("rri", "RRI", "https://www.rri.co.id/rss", "id"),
    ("bbc-indonesia", "BBC Indonesia", "https://feeds.bbci.co.uk/indonesia/rss.xml", "id"),
    ("mongabay", "Mongabay Indonesia", "https://www.mongabay.co.id/feed/", "id"),
]

_URL_DATE = re.compile(r"/(20\d\d)/(\d\d)/(\d\d)/")


MAX_FEED_BYTES = 5 * 1024 * 1024
FEED_DEADLINE_S = 40  # whole request, not per read: a feed that trickles forever can't hang the run
MAX_REDIRECTS = 3


def site(host: str) -> str:
    """Registrable part of a host: detik.com for news.detik.com, rri.co.id for www.rri.co.id."""
    labels = host.lower().rstrip(".").split(".")
    n = 3 if len(labels) >= 3 and len(labels[-1]) == 2 and len(labels[-2]) <= 3 else 2
    return ".".join(labels[-n:])


def fetch(client: httpx.Client, url: str) -> bytes:
    return fetch_feed(client, url)[0]


def fetch_feed(client: httpx.Client, url: str, etag: str | None = None,
               modified: str | None = None) -> tuple[bytes | None, tuple[str | None, str | None]]:
    """GET a feed with a byte cap and an overall deadline. Redirects are followed only within the
    feed's own site, so a hijacked feed can't point the pipeline at another (internal) host.
    With the previous ETag / Last-Modified it asks conditionally; an unchanged feed answers 304 and
    comes back as body None. Returns (body, (etag, last_modified)) to send next time."""
    deadline = time.monotonic() + FEED_DEADLINE_S
    home = site(httpx.URL(url).host)
    headers = {"User-Agent": USER_AGENT}
    if etag:
        headers["If-None-Match"] = etag
    if modified:
        headers["If-Modified-Since"] = modified
    for _ in range(MAX_REDIRECTS + 1):
        with client.stream("GET", url, headers=headers, timeout=15, follow_redirects=False) as r:
            if r.status_code == 304:  # checked first: httpx counts every 3xx as a redirect
                return None, (r.headers.get("etag") or etag, r.headers.get("last-modified") or modified)
            if r.is_redirect:
                target = r.url.join(r.headers.get("location", ""))
                if target.scheme not in ("http", "https") or site(target.host) != home:
                    raise ValueError(f"pengalihan ke host lain ditolak: {target.host or target}")
                url = str(target)
                continue
            r.raise_for_status()
            body = bytearray()
            for chunk in r.iter_bytes():
                body += chunk
                if len(body) > MAX_FEED_BYTES:
                    raise ValueError(f"feed lebih dari {MAX_FEED_BYTES // 1024 // 1024} MB")
                if time.monotonic() > deadline:
                    raise TimeoutError(f"feed tidak selesai dalam {FEED_DEADLINE_S} detik")
            return bytes(body), (r.headers.get("etag"), r.headers.get("last-modified"))
    raise ValueError(f"lebih dari {MAX_REDIRECTS} pengalihan")


def parse(content: bytes) -> list[dict]:
    """Raw items (what gets persisted to data/raw/rss/). Raises when the body is not a feed."""
    feed = feedparser.parse(content)
    if not feed.version:
        raise ValueError(f"bukan feed RSS/Atom: {feed.get('bozo_exception')!s:.120}")
    items = []
    for e in feed.entries:
        published = e.get("published_parsed") or e.get("updated_parsed")
        items.append({
            "title": e.get("title"),
            "link": e.get("link"),
            "summary": e.get("summary"),
            "published": datetime.fromtimestamp(calendar.timegm(published), timezone.utc).isoformat()
            if published else None,
            "guid": e.get("id"),
            "source": dict(e["source"]) if e.get("source") else None,  # Google News: {href, title} of the publisher
        })
    return items


def to_row(item: dict, slug: str, outlet: str, lang: str, fetched_at: str) -> dict | None:
    return article_row(
        url=item.get("link"), title=item.get("title"), outlet=outlet,
        published_at=published_at(item), snippet=item.get("summary"), lang=lang,
        source="pipeline:rss", provenance={"feed": slug, "fetched_at": fetched_at},
    )


def published_at(item: dict) -> datetime | None:
    """Feed date; else the /YYYY/MM/DD/ in the URL (noon WIB = 05:00 UTC); else unknown."""
    if item.get("published"):
        return datetime.fromisoformat(item["published"])
    m = _URL_DATE.search(item.get("link") or "")
    if m:
        try:
            return datetime(int(m[1]), int(m[2]), int(m[3]), 5, tzinfo=timezone.utc)
        except ValueError:
            return None
    return None

"""Raw source items -> article rows: canonical URL, clean text, dedupe."""
import html
import re
from datetime import datetime
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

SNIPPET_CHARS = 400
_TRACKING = re.compile(r"^(utm_.*|fbclid|gclid|dclid|mc_[a-z]+|ref|ref_src|_ga|amp|output|from|src|source)$", re.IGNORECASE)
_TAG = re.compile(r"<[^>]+>")
# Privacy rule (docs/ops/klasifikasi-data.md): no citizen handles, e-mails or phone numbers are stored
# or sent to TypeSafe, so all three are dropped from every title/snippet.
_EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")
_HANDLE = re.compile(r"(?<![\w.])@[A-Za-z0-9_.]{2,30}")
_PHONE = re.compile(r"(?<![\w+])(?:\+?62[\s-]?|0)8[\d\s-]{7,13}\d")


def canonical_url(url: str | None) -> str | None:
    """https, lowercase host, no fragment, no tracking params, no AMP variant, no trailing slash."""
    if not url or not url.strip().lower().startswith(("http://", "https://")):
        return None
    parts = urlsplit(url.strip())
    host = (parts.hostname or "").lower()
    if not host:
        return None
    path = re.sub(r"/amp/?$", "", parts.path) or "/"
    if path != "/":
        path = path.rstrip("/")
    query = urlencode([(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if not _TRACKING.match(k)])
    return urlunsplit(("https", host, path, query, ""))


_BROKEN_AMP = re.compile(r"(?<!&)amp;(?=#?\w+;)")  # "&amp;nbsp;" whose "&" a feed dropped: "amp;nbsp;"


def unescape_all(text: str) -> str:
    """Some feeds double-escape entities ("&amp;nbsp;") or lose the leading "&"; unescape until stable."""
    for _ in range(3):
        repaired = html.unescape(_BROKEN_AMP.sub("&", text))
        if repaired == text:
            break
        text = repaired
    return text


def clean_text(text: str | None, limit: int | None = None) -> str:
    out = unescape_all(_TAG.sub(" ", text or ""))
    out = _PHONE.sub("", _HANDLE.sub("", _EMAIL.sub("", out)))
    out = re.sub(r"\s+", " ", out).strip()
    if limit and len(out) > limit:
        out = out[: limit - 1].rsplit(" ", 1)[0] + "…"
    return out


def article_row(*, url: str | None, title: str | None, outlet: str | None, published_at: datetime | None,
                snippet: str | None, lang: str, source: str, provenance: dict) -> dict | None:
    """One `articles` row, or None when the item has no usable URL or title."""
    canon = canonical_url(url)
    clean_title = clean_text(title, 500)
    if not canon or not clean_title:
        return None
    return {
        "url": canon,
        "title": clean_title,
        "outlet": outlet,
        "published_at": published_at,
        "snippet": clean_text(snippet, SNIPPET_CHARS) or None,
        "lang": lang,
        "source": source,
        "raw_id": canon,  # = url, so (source, raw_id) can only collide where url already does
        "provenance": provenance,
    }


HINT_KEYS = ("gdelt_issues", "gnews_issues")  # issues whose search query found the article


def dedupe(rows: list[dict]) -> list[dict]:
    """Keep the first row per canonical URL; merge GDELT / Google News issue hints from later duplicates."""
    seen: dict[str, dict] = {}
    for row in rows:
        first = seen.get(row["url"])
        if first is None:
            seen[row["url"]] = row
            continue
        for key in HINT_KEYS:
            if hints := row["provenance"].get(key):
                merged = sorted(set(first["provenance"].get(key, [])) | set(hints))
                first["provenance"] = {**first["provenance"], key: merged}
    return list(seen.values())

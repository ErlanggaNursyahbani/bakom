"""GDELT DOC 2.0 API: article lists and volume timelines per issue keyword set.

Free and keyless, but GDELT allows one request per 5 seconds per IP and answers
a faster caller with a plain-text notice or HTTP 429; `Client` spaces calls (across processes too)
and retries that notice.
"""
import fcntl
import os
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

from ..config import USER_AGENT
from ..normalize import article_row

API = "https://api.gdeltproject.org/api/v2/doc/doc"
MIN_INTERVAL_S = 10.0  # GDELT asks for >= 5 s; a shared egress IP needs more headroom
RATE_LIMIT_WAIT_S = 15.0  # then 30, 60, 120 s
ATTEMPTS = 5
MAX_RECORDS = 75
PACE_FILE = "gdelt_pace"  # in the raw dir, shared by every pipeline process on the host


class Client:
    """Spaces calls MIN_INTERVAL_S apart and backs off on a rate-limit answer (HTTP 429 or GDELT's
    plain-text notice). Once a call still fails after every retry, the client stays `blocked` for
    the rest of the run, so later issues fail fast instead of hammering a blocked IP."""

    def __init__(self, http: httpx.Client, sleep=time.sleep, clock=time.monotonic, pace_file: Path | None = None):
        self.http, self.sleep, self.clock, self.pace_file = http, sleep, clock, pace_file
        self._last = -MIN_INTERVAL_S
        self.blocked = False

    def _wait_turn(self) -> None:
        """Sleep until MIN_INTERVAL_S after the last call. With `pace_file` that counts every process on this
        host (`run` and `search` both pull GDELT from the same IP): the file's mtime is the last call, and
        an exclusive lock on it serialises the wait."""
        if self.pace_file is None:
            wait = self._last + MIN_INTERVAL_S - self.clock()
            if wait > 0:
                self.sleep(wait)
            self._last = self.clock()
            return
        self.pace_file.parent.mkdir(parents=True, exist_ok=True)
        with open(self.pace_file, "a") as f:
            fcntl.flock(f, fcntl.LOCK_EX)  # released when the file closes
            wait = os.fstat(f.fileno()).st_mtime + MIN_INTERVAL_S - time.time()
            if wait > 0:
                self.sleep(min(wait, MIN_INTERVAL_S))  # capped: a clock step must not stall the run
            os.utime(self.pace_file)

    def get(self, params: dict) -> dict:
        if self.blocked:
            raise RuntimeError("GDELT membatasi permintaan; dilewati untuk run ini")
        for attempt in range(ATTEMPTS):
            self._wait_turn()
            r = self.http.get(API, params={**params, "format": "json"},
                              headers={"User-Agent": USER_AGENT}, timeout=45)
            body = r.text.strip()
            limited = r.status_code == 429 or (r.status_code == 200 and not body.startswith("{") and body)
            if not limited:
                r.raise_for_status()
                return r.json() if body else {}  # GDELT answers an empty body when nothing matches
            if attempt < ATTEMPTS - 1:
                self.sleep(RATE_LIMIT_WAIT_S * 2 ** attempt)
        self.blocked = True
        raise RuntimeError(f"GDELT membatasi permintaan (HTTP {r.status_code}): {body[:100]}")

    def artlist(self, query: str, timespan: str | None = None, window: tuple[datetime, datetime] | None = None) -> list[dict]:
        data = self.get({"query": query, "mode": "artlist", "maxrecords": MAX_RECORDS,
                         "sort": "datedesc", **span(timespan, window)})
        return data.get("articles") or []

    def timeline(self, query: str, timespan: str | None = "7d", window: tuple[datetime, datetime] | None = None) -> list[dict]:
        """[{date, value (matching articles), norm (all monitored articles)}] in UTC buckets."""
        data = self.get({"query": query, "mode": "timelinevolraw", **span(timespan, window)})
        series = data.get("timeline") or []
        return series[0].get("data", []) if series else []


def or_terms(keywords: list[str]) -> str:
    """'a b' OR c: phrases (and hyphenated words) quoted. Also used for the Google News search."""
    return " OR ".join(f'"{k}"' if " " in k or "-" in k else k for k in keywords)


def build_query(keywords: list[str]) -> str:
    """('a b' OR c) restricted to Indonesian sources. GDELT wants phrases quoted and OR inside ()."""
    joined = or_terms(keywords)
    return f"({joined}) sourcecountry:indonesia" if len(keywords) > 1 else f"{joined} sourcecountry:indonesia"


def span(timespan: str | None, window: tuple[datetime, datetime] | None) -> dict:
    """Either a relative `timespan` or an absolute (start, end) window as GDELT's UTC YYYYMMDDHHMMSS."""
    if window is None:
        return {"timespan": timespan}
    start, end = (t.astimezone(timezone.utc).strftime("%Y%m%d%H%M%S") for t in window)
    return {"startdatetime": start, "enddatetime": end}


def timespan(seconds: float) -> str:
    """GDELT timespan from a duration: minutes under 2 h, else hours (max 3 months)."""
    minutes = max(15, int(seconds // 60))
    return f"{minutes}min" if minutes < 120 else f"{min(minutes // 60, 24 * 90)}h"


def parse_seendate(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def to_row(item: dict, issue_key: str, outlet_by_domain: dict[str, str], fetched_at: str) -> dict | None:
    domain = (item.get("domain") or "").lower().removeprefix("www.")
    lang = {"indonesian": "id", "english": "en"}.get((item.get("language") or "").lower(), "id")
    return article_row(
        url=item.get("url"), title=item.get("title"), outlet=outlet_by_domain.get(domain, domain or None),
        published_at=parse_seendate(item.get("seendate")), snippet=None, lang=lang,
        source="pipeline:gdelt", provenance={"gdelt_issues": [issue_key], "fetched_at": fetched_at},
    )

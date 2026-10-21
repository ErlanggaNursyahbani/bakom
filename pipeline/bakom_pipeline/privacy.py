"""Citizen privacy at ingest (docs/ops/klasifikasi-data.md §3.5, docs/CONTRACT.md §1).

Raw citizen posts (X, YouTube, TikTok/Instagram via Apify) may only live in the raw staging area, for at most
7 days, with every handle replaced by a keyed hash (HMAC-SHA256, key CITIZEN_HMAC_KEY) before the record is
written. Officials, institutions and outlets keep their names: pass their handles as `public_handles`.
No current source (RSS, GDELT) carries citizen authors; any social source must write through persist_raw,
which applies this to its records.
"""
import hashlib
import hmac

from .config import env

# data/raw/<source>/ directories that hold citizen posts: 7-day retention, handles pseudonymised.
CITIZEN_SOURCES = frozenset({"x", "youtube", "tiktok", "instagram"})
CITIZEN_RAW_KEEP_DAYS = 7
# Record fields that can carry a citizen's handle or display name.
HANDLE_FIELDS = ("handle", "username", "author", "author_handle", "author_name", "channel", "user")


def _norm(handle: str) -> str:
    return handle.strip().lstrip("@").lower()


def pseudonymise(handle: str, key: str) -> str:
    """Stable, non-reversible id for a handle: the same citizen maps to the same id across pulls."""
    if not key:
        raise RuntimeError("CITIZEN_HMAC_KEY belum diisi: data warga tidak boleh disimpan tanpa pseudonimisasi")
    return "w_" + hmac.new(key.encode(), _norm(handle).encode(), hashlib.sha256).hexdigest()[:32]


def scrub_citizen(record: dict, key: str | None = None, public_handles: frozenset[str] = frozenset()) -> dict:
    """Copy of `record` with every handle field pseudonymised, unless it names a public account."""
    key = key if key is not None else env("CITIZEN_HMAC_KEY")
    public = {_norm(h) for h in public_handles}
    return {
        k: (pseudonymise(v, key) if k in HANDLE_FIELDS and isinstance(v, str) and v and _norm(v) not in public else v)
        for k, v in record.items()
    }

"""Citizen privacy at ingest (docs/ops/klasifikasi-data.md §3.5, docs/CONTRACT.md §1).

Raw citizen posts (X, YouTube, TikTok, Instagram, Facebook, Threads via Apify) may only live in the raw staging
area, for at most 7 days, with every handle replaced by a keyed hash (HMAC-SHA256, key CITIZEN_HMAC_KEY) before
the record is written. Officials, institutions and outlets keep their names: pass their handles as `public_handles`.
No current source (RSS, GDELT) carries citizen authors; any social source must write through persist_raw,
which applies this to its records.
"""
import hashlib
import hmac
import re

from .config import env

# data/raw/<source>/ directories that hold citizen posts: 7-day retention, handles pseudonymised.
CITIZEN_SOURCES = frozenset({"x", "youtube", "tiktok", "instagram", "facebook", "threads"})
CITIZEN_RAW_KEEP_DAYS = 7
# Record fields (at any depth) that can carry a citizen's handle or display name.
HANDLE_FIELDS = frozenset({
    "handle", "username", "screen_name", "display_name", "name", "author", "author_handle", "author_name",
    "channel", "channel_title", "owner", "owner_username", "uploader", "user", "nickName", "ownerUsername", "ownerFullName",
})
# @mentions inside free text (same pattern as normalize._HANDLE: not part of an e-mail or a word).
_MENTION = re.compile(r"(?<![\w.])@([A-Za-z0-9_.]{2,30})")
MIN_KEY_BYTES = 32


def _norm(handle: str) -> str:
    return handle.strip().lstrip("@").lower()


def check_key(key: str) -> None:
    if len(key.encode()) < MIN_KEY_BYTES:
        raise RuntimeError(
            f"CITIZEN_HMAC_KEY kosong atau kurang dari {MIN_KEY_BYTES} byte (buat dengan `openssl rand -base64 32`): "
            "data warga tidak boleh disimpan tanpa pseudonimisasi yang kuat")


def pseudonymise(handle: str, key: str) -> str:
    """Stable, non-reversible id for a handle: the same citizen maps to the same id across pulls."""
    check_key(key)
    return "w_" + hmac.new(key.encode(), _norm(handle).encode(), hashlib.sha256).hexdigest()[:32]


def scrub_citizen(record: dict, key: str | None = None, public_handles: frozenset[str] = frozenset()) -> dict:
    """Copy of `record` with every handle field (nested dicts and lists too) pseudonymised and every @mention in
    free text replaced by its pseudonym, unless it names a public account."""
    key = key if key is not None else env("CITIZEN_HMAC_KEY")
    check_key(key)  # also for a record without handles
    public = {_norm(h) for h in public_handles}

    def mention(m: re.Match) -> str:
        return m[0] if _norm(m[1]) in public else "@" + pseudonymise(m[1], key)

    def scrub(value, field: str | None = None):
        if isinstance(value, dict):
            return {k: scrub(v, k) for k, v in value.items()}
        if isinstance(value, list):
            return [scrub(v, field) for v in value]
        if not isinstance(value, str) or not value:
            return value
        if field in HANDLE_FIELDS:
            return value if _norm(value) in public else pseudonymise(value, key)
        return _MENTION.sub(mention, value)

    return scrub(record)

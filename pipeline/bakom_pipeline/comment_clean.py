"""Cleaning of raw social comments before PRS, per the client's rule ("maks 3/akun, 20/post, tanpa duplikat;
I/B dibuang"). Pure functions over row dicts, no DB.

A row needs `id`, `post_id`, `author_hash`, `text`, `likes` and optionally `provenance` (the label class is read
from provenance.label.class, or from a top-level `class`). Rules, applied in this order:

1. `labelled_I` / `labelled_B`: already labelled irrelevant or bot/template (counted under the rule below
   instead when label.py set the class by that rule, provenance.label.rule).
2. `empty`: no letters or digits at all (empty, emoji-only, punctuation-only).
   `short`: fewer than MIN_LETTERS letters after normalising ("ok", "wkwk" survive only if long enough).
3. `template`: the same or a near-identical text from TEMPLATE_ACCOUNTS or more distinct accounts, a copy-paste
   campaign: every copy goes (class B).
   `duplicate`: the same or a near-identical text again, from fewer accounts: the most-liked copy stays.
4. `per_account`: more than `per_account` comments by one author across the rows given (one issue): the
   most-liked stay.
5. `per_post`: more than `per_post` comments on one post: the most-liked stay.
"""
import re
import unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher

PER_POST = 20
PER_ACCOUNT = 3
MIN_LETTERS = 4
TEMPLATE_ACCOUNTS = 3
NEAR = 0.95         # SequenceMatcher ratio at or above which two normalised texts count as the same (typos)
NEAR_WORDS = 0.8    # or: one text's words all in the other's and word-set Jaccard at or above this (a word added)
REASONS = ("labelled_I", "labelled_B", "empty", "short", "template", "duplicate", "per_account", "per_post")

_URL = re.compile(r"https?://\S+|www\.\S+")
_MENTION = re.compile(r"[@#]\w+")
_REPEAT = re.compile(r"(\w)\1{2,}")  # "mantaaap" -> "mantap"


def normalise(text: str | None) -> str:
    """Lowercase letters and digits only, URLs, @mentions and #tags removed, runs of 3+ equal characters
    collapsed, whitespace folded."""
    t = unicodedata.normalize("NFKC", text or "").lower()
    t = _MENTION.sub(" ", _URL.sub(" ", t))
    t = "".join(c if c.isalnum() else " " for c in t)
    return re.sub(r"\s+", " ", _REPEAT.sub(r"\1", t)).strip()


def junk_reason(text: str | None) -> str | None:
    """'empty' or 'short' for a comment with nothing to read, else None."""
    norm = normalise(text)
    if not norm:
        return "empty"
    return "short" if sum(c.isalpha() for c in norm) < MIN_LETTERS else None


def label_class(row: dict) -> str | None:
    if row.get("class"):
        return row["class"]
    return ((row.get("provenance") or {}).get("label") or {}).get("class")


def _likes(row: dict) -> int:
    return int(row.get("likes") or 0)


def _ranked(rows: list[dict]) -> list[dict]:
    """Most-liked first; ties keep the input order (stable sort)."""
    return sorted(rows, key=lambda r: -_likes(r))


def _same(a: str, b: str) -> bool:
    """Same text up to typos or one added word; a swapped word ("satu" / "dua") is a different comment."""
    if a == b:
        return True
    wa, wb = set(a.split()), set(b.split())
    if (wa <= wb or wb <= wa) and len(wa & wb) / len(wa | wb) >= NEAR_WORDS:
        return True
    m = SequenceMatcher(None, a, b, autojunk=False)
    return m.real_quick_ratio() >= NEAR and m.quick_ratio() >= NEAR and m.ratio() >= NEAR


def clusters(rows: list[dict]) -> list[list[dict]]:
    """Rows grouped by same-or-near-identical normalised text, each group most-liked first."""
    groups: list[tuple[str, list[dict]]] = []
    exact: dict[str, int] = {}
    for r in _ranked(rows):
        norm = normalise(r.get("text"))
        i = exact.get(norm)
        if i is None:
            i = next((n for n, (rep, _) in enumerate(groups) if _same(norm, rep)), None)
        if i is None:
            i = len(groups)
            groups.append((norm, []))
        exact.setdefault(norm, i)
        groups[i][1].append(r)
    return [g for _, g in groups]


def templates(rows: list[dict]) -> set:
    """Ids of rows whose text TEMPLATE_ACCOUNTS or more distinct accounts posted (class B)."""
    out = set()
    for g in clusters(rows):
        if len({r.get("author_hash") for r in g}) >= TEMPLATE_ACCOUNTS:
            out |= {r["id"] for r in g}
    return out


def clean_report(rows: list[dict], per_post: int = PER_POST, per_account: int = PER_ACCOUNT
                 ) -> tuple[list[dict], dict]:
    """(rows kept, counts) for the comments of one issue. Counts carry `in`, `kept` and one entry per rule in
    REASONS, e.g. {"in": 300, "kept": 238, "short": 20, ...} for "300 komentar → 238 valid"."""
    reasons: Counter = Counter({k: 0 for k in REASONS})
    live = []
    for r in rows:
        cls = label_class(r)
        rule = ((r.get("provenance") or {}).get("label") or {}).get("rule")  # set when label.py ruled it out
        why = (rule if rule in REASONS else f"labelled_{cls}") if cls in ("I", "B") else junk_reason(r.get("text"))
        if why:
            reasons[why] += 1
        else:
            live.append(r)
    keep = []
    for g in clusters(live):
        if len({r.get("author_hash") for r in g}) >= TEMPLATE_ACCOUNTS:
            reasons["template"] += len(g)
        else:
            keep.append(g[0])
            reasons["duplicate"] += len(g) - 1
    for key, cap, reason in (("author_hash", per_account, "per_account"), ("post_id", per_post, "per_post")):
        seen: dict = defaultdict(int)
        nxt = []
        for r in _ranked(keep):
            k = r.get(key)
            if k is not None and seen[k] >= cap:
                reasons[reason] += 1
                continue
            seen[k] += 1
            nxt.append(r)
        keep = nxt
    order = {id(r): n for n, r in enumerate(rows)}
    kept = sorted(keep, key=lambda r: order[id(r)])
    return kept, {"in": len(rows), "kept": len(kept), **reasons}


def clean(rows: list[dict], per_post: int = PER_POST, per_account: int = PER_ACCOUNT) -> list[dict]:
    """The comments of one issue that count for PRS, in input order. See clean_report for the counts."""
    return clean_report(rows, per_post, per_account)[0]

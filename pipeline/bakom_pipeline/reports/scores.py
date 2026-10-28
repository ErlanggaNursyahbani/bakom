"""MAS and PRS for the Laporan v2 builders (daily_lite, media_v2, pejabat, topik).

MAS (Media Agenda Score, -100..+100, one decimal) = the difference between pro and kontra headlines, weighted by media
type (the 26 Okt reference, Media Summary p3: "bobot media nasional/asing 1,0, daerah 0,75, dan media pemerintah 0,5"):
100 x sum(weight x label) / sum(weight), label = +1 pro / 0 netral / -1 kontra. The label is the sign of
articles.stance (Jev), or articles.sentiment when there is no stance, so the pro/netral/kontra bars of a report and its
MAS count the same headlines. Media types (media_class): "publik" (ANTARA, RRI, TVRI, InfoPublik) and "pemerintah"
(.go.id sites, ministries, Polri/Tribrata, Pemda) weigh 0.5; "nasional" (NATIONAL) and "asing" (foreign or not in
Indonesian) 1.0; every other outlet is "daerah" (regional and other portals) at 0.75. Articles without a label are left
out; no label at all gives None ("belum ada data"), never 0.

PRS (Public Reaction Score, -100..+100, one decimal; handover-laporan-v2.md item 3 and the 26 Okt references):
PRS = 0,6·C + 0,2·S + 0,2·H. C = the stance of the cleaned, labelled public comments (social_comments, migration 026;
class P +1 / N 0 / K -1, I and B dropped, comment_clean.clean caps per post and per account), S = the stance of the
labelled social posts, H = the stance of the headlines (% pro - % kontra, unweighted: MAS is the weighted one). Each
is 100 x mean(label). How a missing part counts follows the reference: a source the edition does not have at all
(e.g. no labelled posts) leaves the formula and the other weights scale up to 1; a subject with no data in a source
the edition does have (an official nobody commented on) counts it as 0, so "PRS tanpa komentar hanya bersandar pada
unggahan dan judul berita, sehingga mendekati 0" (Peta Pejabat 26 Okt p5). * (indicative) = fewer comments than 60% of
the target ("sampel komentar di bawah 60% target"; target = settings prs_comments.per_issue, 200, for an issue;
OFFICIAL_TARGET for an official, so under 30 as the Peta Pejabat reads, and also under 10 headlines there). The
sample grade of the Peta Pejabat: "terukur" >= 10 comments, "indikatif" 1-9, else "unggahan saja" / "judul berita saja".
PTS (Perception Total Score) = ½ MAS + ½ PRS, the PRS weight scaled down with the comment sample below 60% of the
target (the rest goes to MAS, *): "Komentar warga <30: bobot PRS dikurangi, sisanya ke MAS".

No comment table, or no labelled comment in the edition's window (Apify off, out of credits, labels not run):
load_comments is None, every PRS and PTS is None and the templates show "—" / "belum terhubung".
"""
import logging
import re
from datetime import datetime
from urllib.parse import urlparse

import psycopg

WEIGHT = {"nasional": 1.0, "asing": 1.0, "daerah": 0.75, "publik": 0.5, "pemerintah": 0.5}
PUBLIC = {"antara", "antara english", "antara foto", "rri", "tvri", "tvri news", "infopublik"}
# National private outlets (lowercase outlet names as the feeds spell them); the rest is regional or other portals.
NATIONAL = {
    "detik", "detikcom", "tribunnews", "tribunnews.com", "kompas", "kompas.com", "kompas.id", "kompas tv", "kompastv",
    "media indonesia", "cnbc indonesia", "cnn indonesia", "jpnn", "jpnn.com", "viva", "viva.co.id", "liputan6",
    "liputan6.com", "inews", "inews.id", "okezone", "sindonews", "kumparan", "republika", "kontan", "tempo", "tempo.co",
    "warta ekonomi", "jawa pos", "jawapos", "katadata", "metro tv", "metrotvnews", "bisnis", "bisnis.com",
    "bloomberg technoz", "rmol.id", "rm.id", "rakyat merdeka", "suara", "suara.com", "inilah.com", "investor.id",
    "investortrust", "beritasatu", "tirto", "tirto.id", "idn times", "merdeka", "merdeka.com", "medcom.id", "tvonenews",
    "tvone", "idx channel", "hukumonline", "elshinta", "genpi.co", "akurat.co", "voi.id", "gatra", "kumparan.com",
    "the jakarta post", "jakarta globe", "tempo english", "harian kompas", "koran tempo", "rcti+", "mnc portal",
    "okezone.com", "sindonews.com", "antvklik", "idntimes", "cnbcindonesia", "katadata.co.id", "disway", "harian disway",
    "kontan.co.id", "bisnis indonesia", "ntvnews.id", "nusantaratv", "law-justice.co", "monitor indonesia"}
FOREIGN = {"bbc", "bbc indonesia", "bbc news indonesia", "voa indonesia", "dw", "reuters", "bloomberg", "al jazeera",
           "the straits times", "straits times", "cna", "channel newsasia", "south china morning post", "scmp",
           "nikkei asia", "the guardian", "financial times", "associated press", "ap news", "afp", "the diplomat"}
# Government outlets by name (Google News links hide the .go.id host)
GOV = re.compile(r"^(?:kementerian|kemenko|kemen[a-z]+\b|pemerintah|pemprov|pemkab|pemkot|direktorat|sekretariat|setkab|"
                 r"presiden ri|website resmi|tribrata|media hub|humas|media center|divisi humas|polri|polda|polres|bnpb|"
                 r"bpbd|badan |dinas |diskominfo|kominfo|komdigi|portal resmi)", re.IGNORECASE)
_SIGN = {"positif": 1, "netral": 0, "negatif": -1}
log = logging.getLogger(__name__)

PRS_WEIGHTS = {"C": 0.6, "S": 0.2, "H": 0.2}  # comments, social posts, headlines
PRS_DEFAULTS = {"enabled": False, "per_issue": 200, "per_post": 20, "per_account": 3}  # settings 'prs_comments'
OFFICIAL_TARGET = 50  # comments per official: * below 60% of it (30), as the Peta Pejabat note reads
INDICATIVE_SHARE = 0.6  # * = comment sample below this share of the target
MEASURED = 10  # comments before an official's PRS is "terukur" (1-9 = "indikatif")
MIN_COMMENT_SCORE = 5  # comments before the comment score alone ("skor komentar") is shown
CLASS = {"P": 1, "N": 0, "K": -1}  # comment classes that count; I (irrelevant) and B (bot/template) are dropped


def media_class(a: dict) -> str:
    """publik / pemerintah / nasional / asing / daerah of an article (dict with outlet, url and lang)."""
    o = (a.get("outlet") or "").strip().lower()
    if o in PUBLIC:
        return "publik"
    host = urlparse(a.get("url") or "").netloc.lower().split(":")[0]
    if host.endswith(".go.id") or GOV.match(o):
        return "pemerintah"
    if o in NATIONAL:
        return "nasional"
    if o in FOREIGN or (a.get("lang") or "id") not in ("id", "ms"):
        return "asing"
    return "daerah"


def weight(a: dict) -> float:
    return WEIGHT[media_class(a)]


def label(a: dict) -> int | None:
    """+1 pro / 0 netral / -1 kontra: the sign of stance, else the sentiment label; None when neither exists."""
    s = a.get("stance")
    if s is not None:
        s = float(s)
        return 1 if s > 0 else -1 if s < 0 else 0
    return _SIGN.get(a.get("sentiment") or "")


def mas(rows: list[dict], _weights=None) -> float | None:
    """MAS of article rows (dicts with outlet, url, lang and stance / sentiment, as build_common.articles returns), one
    decimal. The second argument (the outlet weights of an earlier version) is ignored."""
    num = den = 0.0
    for a in rows:
        if (v := label(a)) is None:
            continue
        w = weight(a)
        num += w * v
        den += w
    return round(100 * num / den, 1) if den else None


def mas_by(rows: list[dict], _weights=None, key=None) -> dict:
    """{key(row): MAS} for each group of rows (e.g. key=lambda a: a['issue_key'] or a['outlet'])."""
    groups: dict = {}
    for a in rows:
        if (k := key(a)) is not None:
            groups.setdefault(k, []).append(a)
    return {k: mas(g) for k, g in groups.items()}


def weight_sql(p: dict) -> str:
    """media_class weights as a SQL expression over columns outlet, url and lang (params added to p)."""
    p.update(w_pub=sorted(PUBLIC), w_nat=sorted(NATIONAL), w_for=sorted(FOREIGN),
             w_gov=GOV.pattern.replace("(?:", "(").replace(r"\b", r"\M"))
    return ("(case when lower(trim(outlet)) = any(%(w_pub)s) then 0.5"
            " when url ~* '^https?://[^/]*\\.go\\.id([:/]|$)' or trim(outlet) ~* %(w_gov)s then 0.5"
            " when lower(trim(outlet)) = any(%(w_nat)s) then 1.0"
            " when lower(trim(outlet)) = any(%(w_for)s) or coalesce(lang, 'id') not in ('id', 'ms') then 1.0"
            " else 0.75 end)")


def label_sql() -> str:
    """label() in SQL over columns stance and sentiment."""
    return ("(case when stance is not null then sign(stance)::int when sentiment = 'positif' then 1"
            " when sentiment = 'netral' then 0 when sentiment = 'negatif' then -1 end)")


def outlet_weights(_con: psycopg.Connection | None = None, _end: datetime | None = None) -> dict:
    """The outlet weights of an earlier MAS (each outlet's share of 30 days of articles): mas() weighs by media type
    now, so this is {}; kept for the builders that still pass weights along."""
    return {}


# ---------------------------------------------------------------------------- PRS / PTS

def prs_settings(con: psycopg.Connection) -> dict:
    """settings 'prs_comments' over PRS_DEFAULTS (comments.load_settings once the collector has it)."""
    try:
        from .. import comments
        return {**PRS_DEFAULTS, **comments.load_settings(con)}
    except (ImportError, AttributeError):
        row = con.execute("select value from settings where key = 'prs_comments'").fetchone()
        return {**PRS_DEFAULTS, **((row or {}).get("value") or {})}


def _clean(rows: list[dict], per_post: int, per_account: int) -> list[dict]:
    """comment_clean.clean (label agent); until it exists, the per-post and per-account caps alone (likes desc)."""
    try:
        from .. import comment_clean
    except ImportError:
        kept, n_post, n_acc = [], {}, {}
        for r in sorted(rows, key=lambda r: -(r.get("likes") or 0)):
            p, a = r["post_id"], r.get("author_hash")
            if n_post.get(p, 0) < per_post and (a is None or n_acc.get(a, 0) < per_account):
                n_post[p], n_acc[a] = n_post.get(p, 0) + 1, n_acc.get(a, 0) + 1
                kept.append(r)
        return kept
    return comment_clean.clean(rows, per_post, per_account)


def comment_class(c: dict) -> str | None:
    """P / K / N / I / B from provenance.label.class, else from the sign of stance; None = not labelled."""
    cls = ((c.get("provenance") or {}).get("label") or {}).get("class")
    if cls:
        return cls
    s = c.get("stance")
    return None if s is None else "P" if float(s) > 0 else "K" if float(s) < 0 else "N"


def load_comments(con: psycopg.Connection, start: datetime, end: datetime) -> list[dict] | None:
    """The cleaned, labelled public comments of the window (comment time, else its post's), one query with their post
    (post_text, post_url, post_issue), cleaned per issue; C counts P / K / N with a stance. None when social_comments does not exist or nothing in the window is
    labelled: the report's PRS stays None ("belum terhubung")."""
    if not con.execute("select to_regclass('social_comments') as t").fetchone()["t"]:
        return None
    cfg = prs_settings(con)
    rows = [dict(r) for r in con.execute(
        """select c.id, c.post_id, c.platform, c.external_id, c.text, c.author_hash, coalesce(c.likes, 0) as likes,
                  coalesce(c.published_at, p.published_at) as published_at, coalesce(c.issue_key, p.issue_key) as issue_key,
                  c.stance, c.provenance, p.text as post_text, p.url as post_url, p.issue_key as post_issue
           from social_comments c join social_posts p on p.id = c.post_id
           where coalesce(c.published_at, p.published_at) > %s and coalesce(c.published_at, p.published_at) <= %s""",
        (start, end))]
    groups: dict = {}
    for r in rows:  # comment_clean counts the account cap within one issue's comments
        groups.setdefault(r["issue_key"], []).append(r)
    kept = [r for g in groups.values() for r in _clean(g, int(cfg["per_post"]), int(cfg["per_account"]))
            if comment_class(r) in CLASS and r.get("stance") is not None]  # I / B keep a null stance
    log.info("PRS comments %s..%s: %d raw, %d kept", start, end, len(rows), len(kept))
    return kept or None


def _score(values: list[int]) -> float | None:
    return round(100 * sum(values) / len(values), 1) if values else None


def post_label(p: dict) -> int | None:
    """+1 / 0 / -1 of a social post with a stance label (provenance.label or stance, as a comment); None without."""
    cls = comment_class(p) if (p.get("provenance") or {}).get("label") or p.get("stance") is not None else None
    return CLASS.get(cls)


def sources(comments: list[dict] | None, posts=(), rows=()) -> set[str]:
    """The PRS parts the edition has at all: C when comments loaded, S when any post is labelled, H when any
    headline is. A part outside this set leaves the formula; inside it, a subject without data scores 0 there."""
    have = {"C"} if comments is not None else set()
    if any(post_label(p) is not None for p in posts):
        have.add("S")
    if any(label(a) is not None for a in rows):
        have.add("H")
    return have


def prs(comments: list[dict] | None = None, posts=(), rows=(), target: int = PRS_DEFAULTS["per_issue"],
        have: set[str] | None = None, min_headlines: int = 0) -> dict | None:
    """PRS of one subject: {value, indicative, n_comments, n_posts, n_headlines, components {C, S, H}, comment_score,
    grade, split {pro, netral, kontra} (% of comments)}. comments None (not connected) -> None; [] = connected, none
    for this subject. have = sources() of the whole edition (default: of these rows)."""
    if comments is None:
        return None
    have = sources(comments, posts, rows) if have is None else have | {"C"}
    vals = [CLASS[comment_class(c)] for c in comments]
    comps = {"C": _score(vals), "S": _score([v for p in posts if (v := post_label(p)) is not None]),
             "H": _score([v for a in rows if (v := label(a)) is not None])}
    w = {k: PRS_WEIGHTS[k] for k in PRS_WEIGHTS if k in have}
    num = sum(w[k] * (comps[k] or 0.0) for k in w)
    value = round(num / sum(w.values()), 1)
    n, nh = len(vals), sum(label(a) is not None for a in rows)
    n_posts = sum(post_label(p) is not None for p in posts)
    split = ({"pro": round(100 * vals.count(1) / n, 1), "netral": round(100 * vals.count(0) / n, 1),
              "kontra": round(100 * vals.count(-1) / n, 1)} if n else None)
    return {"value": value, "indicative": n < INDICATIVE_SHARE * target or nh < min_headlines, "n_comments": n,
            "n_posts": n_posts, "n_headlines": nh, "components": comps, "split": split,
            "comment_score": comps["C"] if n >= MIN_COMMENT_SCORE else None,
            "grade": grade(n, n_posts, nh)}


def grade(n_comments: int, n_posts: int = 0, n_headlines: int = 0) -> str:
    """The Peta Pejabat's "Data warga" column."""
    return ("terukur" if n_comments >= MEASURED else "indikatif" if n_comments else "unggahan saja" if n_posts
            else "judul berita saja")


def value(p: dict | None) -> float | None:
    return p["value"] if p else None


def indicative(p: dict | None) -> bool:
    return bool(p and p["indicative"])


def by_issue(comments: list[dict] | None, posts=(), rows=(), target: int = PRS_DEFAULTS["per_issue"],
             key=lambda r: r["issue_key"]) -> dict:
    """{issue key: prs()} for every issue with headlines, posts or comments; {} when comments is None."""
    if comments is None:
        return {}
    have = sources(comments, posts, rows)
    cs, ps, rs = ({k: g for k, g in _group(x, key).items()} for x in (comments, posts, rows))
    return {k: prs(cs.get(k, []), ps.get(k, []), rs.get(k, []), target, have) for k in {*cs, *ps, *rs} if k is not None}


def _group(rows, key) -> dict:
    out: dict = {}
    for r in rows:
        out.setdefault(key(r), []).append(r)
    return out


def on_posts_naming(comments: list[dict] | None, entities: list[dict], posts=()) -> tuple[dict, dict]:
    """({entity key: its comments}, {entity key: its posts}): comments on posts whose text names the entity (an
    official / institution of build_common, matched as build_common.mentions matches headlines)."""
    from . import build_common as b  # build_common imports this module

    if not comments and not posts:
        return {}, {}
    texts = {c["post_id"]: {"id": c["post_id"], "title": c.get("post_text") or "", "snippet": ""} for c in comments or []}
    by_post = {k: {a["id"] for a in v} for k, v in b.mentions(list(texts.values()), entities).items()}
    plain = [{"id": i, "title": p.get("text") or "", "snippet": "", "_p": p} for i, p in enumerate(posts)]
    return ({k: [c for c in comments or [] if c["post_id"] in ids] for k, ids in by_post.items()},
            {k: [a["_p"] for a in v] for k, v in b.mentions(plain, entities).items()})


def for_entities(comments: list[dict] | None, entities: list[dict], rows_of: dict, posts=(),
                 target: int = OFFICIAL_TARGET, min_headlines: int = 0, all_rows=()) -> dict:
    """{entity key: prs()} per official / institution: C from the comments on posts naming it, S from the posts
    naming it, H from rows_of[key] (its headlines). {} when comments is None."""
    if comments is None:
        return {}
    have = sources(comments, posts, all_rows or [a for rs in rows_of.values() for a in rs])
    cs, ps = on_posts_naming(comments, entities, posts)
    keys = [e.get("slug") or e["abbr"] for e in entities]
    return {k: prs(cs.get(k, []), ps.get(k, []), rows_of.get(k, []), target, have, min_headlines) for k in keys
            if k in rows_of or k in cs or k in ps}


def pts(mas_value: float | None, p: dict | None, target: int = OFFICIAL_TARGET) -> dict | None:
    """PTS = (1 - w) x MAS + w x PRS, w = ½ x the comment sample's share of 60% of the target (capped at 1):
    {value, weight, indicative}. None without MAS or PRS."""
    if mas_value is None or p is None:
        return None
    w = 0.5 * min(1.0, p["n_comments"] / (INDICATIVE_SHARE * target))
    return {"value": round((1 - w) * mas_value + w * p["value"], 1), "weight": w, "indicative": w < 0.5}


def top_comments(comments: list[dict], n: int = 8, per_post: int = 2) -> list[dict]:
    """The most liked comments, at most per_post from one post (text only: comments carry no handle)."""
    out, seen = [], {}
    for c in sorted(comments, key=lambda c: (-(c.get("likes") or 0), c["id"])):
        if seen.get(c["post_id"], 0) < per_post and (c.get("text") or "").strip():
            seen[c["post_id"]] = seen.get(c["post_id"], 0) + 1
            out.append(c)
    return out[:n]

"""Issue discovery: new national issues emerge every day, so the tracked set grows from the news itself.

Pool: over the last WINDOW_H hours, the labelled articles whose title no active issue's keywords match, one per
(title, outlet), government articles (Jev/Claude `about_government` >= MIN_GOV) first, then newest first, at most
MAX_POOL. Not only government articles: the labels call "Harga cabai masih mahal" or most Singapore gas stories "not
about the government", yet such stories are national issues; the government share is checked on the result. One `claude -p` call
(label.call_claude: no tools, no MCP, no session, temp-dir cwd) groups those titles into issues and answers per group:
a new issue (key, name, short_name, about, keywords, responsible_kl) or the same issue as an existing one (extra
keywords). Grouping is Claude's: word-overlap clusters on these titles were dominated by verbs ("perkuat", "dukung")
and split the real stories, because the pool is small and every title is about the government.

The answer is checked in code, not trusted. Keywords must be specific (not generic, not another issue's, none
matching more than MAX_KEYWORD_SHARE of the window) and find the group's own titles. Volume is counted on the
keywords, over the whole window: a new issue needs MIN_ARTICLES articles from MIN_OUTLETS outlets, at least
MIN_GOV_SHARE of them about the government. A proposal close
to an existing issue (same key, similar name, shared keywords) extends that issue's keywords instead of creating a
near-duplicate, and one close to a retired auto issue brings it back. At most MAX_NEW new issues per run, inserted
with origin 'auto'. Then the window's labelled articles are re-tagged with the matcher (so the next score sees them):
those with no issue, and those a new issue's keywords match while their own issue's do not (Jev or Claude had to pick
from a list without the new issue). Then `last_seen` moves on for every issue with articles, and an auto issue with none for RETIRE_DAYS is
retired (active = false). Seed issues are never retired here.
"""
import difflib
import json
import logging
import re
from collections import Counter
from collections.abc import Callable
from datetime import datetime, timedelta

import psycopg

from . import label
from .config import now_utc
from .issues import ISSUES, load_issues, match_issues, set_issues

log = logging.getLogger(__name__)

WINDOW_H = 48
MIN_GOV = 0.5           # about_government at or above this = a government article
MAX_POOL = 600          # titles per Claude call
MIN_ARTICLES = 4        # unique (title, outlet) matching a new issue's keywords in the window
MIN_OUTLETS = 3
MIN_GOV_SHARE = 0.3     # of those articles, about the government
MAX_NEW = 8             # new issues per run
MAX_KEYWORDS = 24       # per issue, after extensions
MAX_EXTEND = 3          # keywords added to an existing issue per run (an existing issue drifts slowly)
MAX_KEYWORD_SHARE = 0.03  # a keyword matching more of the window than this is too broad to tag with,
BROAD_FLOOR = 20          # ... unless it matches no more than this many articles
RETIRE_DAYS = 7
NAME_SIMILAR = 0.8      # difflib ratio of normalised names
KEY_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

# Words that say "government" or "news", not which issue: never a keyword on their own.
_GENERIC_WORDS = """
pemerintah pemerintahan presiden wapres wakil menteri kementerian kemenko dinas badan lembaga negara nasional
indonesia ri prabowo gibran jokowi istana dpr mpr dprd komisi fraksi partai pemkab pemkot pemprov kabupaten kota
provinsi gubernur bupati walkot polisi polri polda polres tni kapolri jakarta program kebijakan anggaran apbn rakyat
masyarakat publik pejabat warga harga kasus berita viral video survei bantuan ekonomi hukum politik daerah
"""
GENERIC = frozenset(_GENERIC_WORDS.split())


def _pat(phrase: str) -> re.Pattern:
    """issues.py's matching for one phrase: whole words, any whitespace between them."""
    return re.compile(rf"(?<![\w-]){r'\s+'.join(map(re.escape, phrase.split()))}(?![\w-])", re.IGNORECASE)


def _outlet(r: dict) -> str:
    return (r.get("outlet") or "").strip().lower()


def unique(rows: list[dict]) -> list[dict]:
    """One article per (title, outlet): the same story syndicated or pulled twice counts once."""
    seen, out = set(), []
    for r in rows:
        k = ((r["title"] or "").strip().lower(), _outlet(r))
        if k[0] and k not in seen:
            seen.add(k)
            out.append(r)
    return out


def pool(rows: list[dict], active: set[str]) -> list[dict]:
    """Articles whose title no active issue's keywords match, government ones first (rows: unique, newest first)."""
    free = [r for r in rows if not match_issues(r["title"], active)]
    return sorted(free, key=lambda r: (r["gov"] or 0) < MIN_GOV)[:MAX_POOL]


def prompt(titles: list[dict], known: dict[str, dict]) -> str:
    issues = "\n".join(f"- {k}: {v['name']} ({v['about']}); kata kunci: {', '.join(v['keywords'][:8])}"
                       for k, v in sorted(known.items()))
    lines = "\n".join(f"{n}. {r['title']} [{r['outlet']}]" for n, r in enumerate(titles))
    return (
        "You maintain the list of national issues that the Indonesian government's communication office (Bakom)"
        " monitors daily. An issue is a specific story, policy, programme, controversy, hoax, incident or public"
        " problem that involves the government and that people are reading about now, e.g. a hoax about BPJS, a"
        " diplomatic spat, a price spike, a drought, a wave of drug busts, a teachers' welfare dispute.\n\n"
        f"Issues already monitored:\n{issues}\n\n"
        "Below are numbered Indonesian news titles from the last two days that none of these issues' keywords match."
        " Group the titles that report the same issue. Report only groups of at least 3 titles from at least 2"
        " different outlets [in brackets]; ignore routine or ceremonial news, regional routine, obituaries, schedules,"
        " foreign news with no Indonesian government angle, a single meeting, visit or ceremony, and titles that only"
        " share a word. For each group give:\n"
        '- "new" when it is an issue not monitored yet: key (kebab-case, Indonesian, max 40 characters), name'
        " (Indonesian, max 40 characters, like the existing names), short_name (max 20 characters), about (one"
        " Indonesian sentence: what the issue covers), keywords (3 to 10 lowercase phrases found in these titles that"
        " will tag future articles on the issue: the core term most of them share, e.g. \"narkoba\", \"ekspor gas\","
        ' "guru honorer", "bpjs dihapus", plus recurring names of people, places or programmes; never a generic word'
        " alone such as pemerintah, presiden, menteri, prabowo, dpr, polisi, harga, kasus) and responsible_kl (short names of"
        " the ministries or agencies in charge, e.g. Kemenkes, BPJS Kesehatan).\n"
        '- "existing" when it is an issue already monitored: existing_key and keywords (up to 3 phrases from these'
        " titles that name that issue unmistakably and should also tag it; none when its keywords already do).\n"
        "titles: the numbers of the titles in the group.\n\n"
        f"Titles:\n{lines}\n\n"
        'Answer with only a JSON array, no prose: [{"verdict": "new", "key": "...", "name": "...", "short_name":'
        ' "...", "about": "...", "keywords": ["..."], "responsible_kl": ["..."], "titles": [0, 5, 9]},'
        ' {"verdict": "existing", "existing_key": "...", "keywords": ["..."], "titles": [3, 4, 12]}]')


def parse(out: str) -> list[dict]:
    got = json.loads(out[out.index("["):out.rindex("]") + 1])
    return [a for a in got if isinstance(a, dict)]


def _norm(s: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", (s or "").lower()))


def clean_keywords(words, texts: list[str], hits: list[str], taken: set[str]) -> list[str]:
    """Lowercase, specific keywords: not generic, not in `taken` (another issue's), matching at most
    MAX_KEYWORD_SHARE of `texts` (the window) and at least one of `hits` (the group's titles)."""
    out = []
    limit = max(BROAD_FLOOR, MAX_KEYWORD_SHARE * len(texts))
    for w in words or []:
        w = " ".join(str(w).lower().split())
        if not 3 <= len(w) <= 60 or w in GENERIC or w in taken or w in out or not re.search(r"[a-z]", w):
            continue
        pat = _pat(w)
        if not any(pat.search(t) for t in hits) or sum(1 for t in texts if pat.search(t)) > limit:
            continue
        out.append(w)
    return out


def coverage(keywords: list[str], rows: list[dict]) -> tuple[int, int, int]:
    """(articles, outlets, government articles) of the unique window `rows` whose title or snippet matches any of
    `keywords`."""
    if not keywords:
        return 0, 0, 0
    pats = [_pat(w) for w in keywords]
    hit = [r for r in rows if any(p.search(f"{r['title']} {r.get('snippet') or ''}") for p in pats)]
    return len(hit), len({_outlet(r) for r in hit}), sum(1 for r in hit if (r["gov"] or 0) >= MIN_GOV)


def near(prop: dict, known: dict[str, dict]) -> str | None:
    """The existing issue a new proposal duplicates: same key, a similar name, or shared keywords (prop: key, name,
    keywords, proposed)."""
    if prop["key"] in known:
        return prop["key"]
    # The proposed keywords as Claude gave them: the cleaned list has already lost those another issue holds.
    kws = set(prop["keywords"]) | {" ".join(str(w).lower().split()) for w in prop.get("proposed") or []}
    for k, v in known.items():
        names = {_norm(v["name"]), _norm(v.get("short_name") or "")} - {""}
        if any(difflib.SequenceMatcher(None, _norm(prop["name"]), n).ratio() >= NAME_SIMILAR for n in names):
            return k
        shared = kws & set(v["keywords"])
        if len(shared) >= 2 or (shared and len(shared) * 3 >= len(kws)):
            return k
    return None


def plan(titles: list[dict], answers: list[dict], known: dict[str, dict], rows: list[dict]) -> dict:
    """What to write: {"new": [...], "extend": {key: [keywords]}, "reactivate": [keys], "skipped": [...]}.
    `titles` = the pool Claude saw, `rows` = every unique window article, `known` = every issue with keywords:
    {key: {name, short_name, about, keywords, active, origin}}."""
    texts = [f"{r['title']} {r.get('snippet') or ''}" for r in rows]
    taken = {w for v in known.values() for w in v["keywords"]}
    new: dict[str, dict] = {}
    extend: dict[str, list[str]] = {}
    reactivate: list[str] = []
    skipped = []

    def add_kw(key: str, words, hits: list[str]) -> None:
        have = known[key]["keywords"] + extend.get(key, [])
        mine = set(known[key]["keywords"])
        fresh = [w for w in clean_keywords(words, texts, hits, taken - mine) if w not in have]
        room = max(0, min(MAX_EXTEND - len(extend.get(key, [])), MAX_KEYWORDS - len(have)))
        if fresh[:room]:
            extend.setdefault(key, []).extend(fresh[:room])
            taken.update(fresh[:room])
        if not known[key]["active"] and key not in reactivate:
            reactivate.append(key)

    for a in answers:
        group = [titles[i] for i in a.get("titles") or [] if isinstance(i, int) and 0 <= i < len(titles)]
        hits = [r["title"] for r in group]
        label_ = a.get("key") or a.get("existing_key") or "?"
        if not hits:
            skipped.append({"group": label_, "reason": "tanpa judul"})
            continue
        if a.get("verdict") == "existing" and a.get("existing_key") in known:
            add_kw(a["existing_key"], a.get("keywords"), hits)
            continue
        if a.get("verdict") != "new":
            skipped.append({"group": label_, "reason": f"verdict {a.get('verdict')!r}"})
            continue
        key = str(a.get("key") or "").strip().lower()
        name = " ".join(str(a.get("name") or "").split())[:60]
        if not KEY_RE.match(key) or len(key) > 48 or not name:
            skipped.append({"group": label_, "reason": "kunci atau nama tidak valid"})
            continue
        prop = {"key": key, "name": name,
                "short_name": " ".join(str(a.get("short_name") or "").split())[:24] or name[:24],
                "about": " ".join(str(a.get("about") or "").split())[:300] or name,
                "keywords": clean_keywords(a.get("keywords"), texts, hits, taken), "proposed": a.get("keywords"),
                "responsible_kl": [str(x).strip()[:40] for x in (a.get("responsible_kl") or []) if str(x).strip()][:6],
                "sample": hits[:5]}
        dup = near(prop, known)
        if dup:
            add_kw(dup, a.get("keywords"), hits)
            skipped.append({"group": key, "reason": f"duplikat {dup}: kata kunci ditambahkan ke sana"})
            continue
        if key in new:  # a second group of the same new issue
            new[key]["keywords"] += [w for w in prop["keywords"] if w not in new[key]["keywords"]]
            new[key]["sample"] += hits[:2]
        else:
            new[key] = prop
        taken.update(prop["keywords"])
    accepted = []
    for p in new.values():
        p["keywords"] = p["keywords"][:MAX_KEYWORDS]
        p["articles"], p["outlets"], gov = coverage(p["keywords"], rows)
        if not p["keywords"]:
            skipped.append({"group": p["key"], "reason": "kata kunci terlalu umum atau tidak ada di judul",
                            "proposed": p["proposed"]})
        elif p["articles"] < MIN_ARTICLES or p["outlets"] < MIN_OUTLETS:
            skipped.append({"group": p["key"], "reason": f"volume kurang ({p['articles']} berita, {p['outlets']} media)",
                            "keywords": p["keywords"], "proposed": p["proposed"]})
        elif gov < MIN_GOV_SHARE * p["articles"]:
            skipped.append({"group": p["key"], "reason": f"bukan isu pemerintah ({gov} dari {p['articles']} berita)",
                            "keywords": p["keywords"]})
        else:
            accepted.append(p)
    accepted.sort(key=lambda p: (-p["outlets"], -p["articles"]))
    for p in accepted[MAX_NEW:]:
        skipped.append({"group": p["key"], "reason": "melebihi batas isu baru per run"})
    return {"new": accepted[:MAX_NEW], "extend": extend, "reactivate": reactivate, "skipped": skipped}


def has_columns(con: psycopg.Connection) -> bool:
    """Whether migration 024 (issues.keywords, origin, last_seen ...) is in this database."""
    return con.execute("""select exists (select 1 from information_schema.columns
                          where table_name = 'issues' and column_name = 'origin') as ok""").fetchone()["ok"]


def known_issues(con: psycopg.Connection, migrated: bool = True) -> dict[str, dict]:
    """Every issue with keywords: {key: {name, short_name, active, origin, about, keywords}}."""
    load_issues(con)
    origin = "origin" if migrated else "'seed' as origin"
    # Only the constant column expression above is interpolated.
    rows = con.execute(f"select key, name, short_name, active, {origin} from issues").fetchall()
    return {r["key"]: {**dict(r), "about": ISSUES[r["key"]]["about"], "keywords": list(ISSUES[r["key"]]["keywords"])}
            for r in rows if r["key"] in ISSUES}


def window_rows(con: psycopg.Connection, start: datetime, end: datetime) -> list[dict]:
    return con.execute(
        """select id, title, snippet, outlet, published_at, issue_key,
                  (provenance->'label'->>'about_government')::float as gov
           from articles where source like 'pipeline:%%' and provenance->'label' is not null
             and published_at >= %s and published_at < %s
           order by published_at desc""", (start, end)).fetchall()


def retag(rows: list[dict], active: set[str], fresh: set[str]) -> list[tuple[str, int, str | None]]:
    """(new issue_key, id, old issue_key) for window articles the matcher now tags: those with no issue, and those
    whose best match is a `fresh` issue (created or revived this run) while their own issue's keywords miss."""
    out = []
    for r in rows:
        hits = match_issues(f"{r['title']} {r.get('snippet') or ''}", active)
        if hits and (r["issue_key"] is None or (hits[0] in fresh and r["issue_key"] not in hits)):
            out.append((hits[0], r["id"], r["issue_key"]))
    return out


def with_plan(result: dict) -> dict[str, dict]:
    """ISSUES with the plan's new issues and keyword extensions applied."""
    nxt = {k: {**v, "keywords": list(v["keywords"])} for k, v in ISSUES.items()}
    for p in result["new"]:
        nxt[p["key"]] = {"about": p["about"], "keywords": p["keywords"]}
    for k, words in result["extend"].items():
        if k in nxt:
            nxt[k]["keywords"] += words
    return nxt


def recently_ran(con: psycopg.Connection, every: timedelta) -> bool:
    return con.execute(
        """select exists (select 1 from pipeline_runs where flow = 'discover' and status = 'ok'
             and started_at > now() - %s) as ran""", (every,)).fetchone()["ran"]


def run(con: psycopg.Connection, as_of: datetime | None = None, dry_run: bool = False, ask_claude: bool = True,
        call: Callable[[str], str] = label.call_claude) -> dict:
    """One discovery pass ending at `as_of` (default now). dry_run reads only (Claude is still asked) and reports
    what a write would create, extend, tag and retire."""
    migrated = has_columns(con)
    if not migrated and not dry_run:
        return {"rows_in": 0, "rows_out": 0, "skipped": "migrasi 024_issue_discovery belum diterapkan"}
    as_of = as_of or now_utc()
    start = as_of - timedelta(hours=WINDOW_H)
    known = known_issues(con, migrated)
    active = {k for k, v in known.items() if v["active"]}
    rows = window_rows(con, start, as_of)
    uniq = unique(rows)
    titles = pool(uniq, active)
    out = {"rows_in": len(rows), "rows_out": 0, "dry_run": dry_run, "as_of": as_of.isoformat(), "pool": len(titles)}
    if not ask_claude:
        out["titles"] = [f"{r['title']} [{r['outlet']}]" for r in titles]
    result = {"new": [], "extend": {}, "reactivate": [], "skipped": []}
    if titles and ask_claude:
        try:
            result = plan(titles, parse(call(prompt(titles, known))), known, uniq)
        except Exception as exc:  # noqa: BLE001 - no new issues this run; tagging and retiring still go on
            out["error"] = f"claude: {type(exc).__name__}: {str(exc)[:200]}"
    out.update(result)
    retire_before = as_of - timedelta(days=RETIRE_DAYS)
    if dry_run:  # what the write would tag and retire, with the proposal in the matcher
        saved = {k: dict(v) for k, v in ISSUES.items()}
        try:
            set_issues(with_plan(result))
            fresh = {p["key"] for p in result["new"]} | set(result["reactivate"])
            tags = retag(rows, active | fresh, fresh)
        finally:
            set_issues(saved)
        out["tagged"] = dict(Counter(k for k, _, _ in tags))
        out["moved"] = sum(1 for _, _, old in tags if old)
        out["would_retire"] = [r["key"] for r in con.execute(
            """select key from issues where origin = 'auto' and active
                 and coalesce(last_seen, first_seen, created_at) < %s""", (retire_before,)).fetchall()] if migrated else []
        return out
    with con.transaction():
        for p in result["new"]:
            con.execute(
                """insert into issues (key, name, short_name, kind, responsible_kl, active, about, keywords, origin,
                                       first_seen, last_seen)
                   values (%s, %s, %s, 'issue', %s, true, %s, %s, 'auto', %s, %s) on conflict (key) do nothing""",
                (p["key"], p["name"], p["short_name"], p["responsible_kl"], p["about"], p["keywords"], as_of, as_of))
        for key, words in result["extend"].items():
            con.execute("update issues set keywords = %s where key = %s", (known[key]["keywords"] + words, key))
        if result["reactivate"]:
            con.execute("update issues set active = true, last_seen = %s where key = any(%s) and origin = 'auto'",
                        (as_of, result["reactivate"]))
        load_issues(con)
        active = {r["key"] for r in con.execute("select key from issues where active").fetchall()}
        tags = retag(rows, active, {p["key"] for p in result["new"]} | set(result["reactivate"]))
        if tags:
            with con.cursor() as cur:
                cur.executemany(
                    """update articles set issue_key = %s, provenance = jsonb_set(provenance, '{label,issue_from}',
                         '"keyword"') where id = %s and issue_key is not distinct from %s""", tags)
        con.execute(
            """update issues i set last_seen = greatest(i.last_seen, m.seen) from (
                 select issue_key, max(published_at) as seen from articles where source like 'pipeline:%%'
                   and issue_key is not null and published_at >= %s and published_at < %s group by issue_key) m
               where i.key = m.issue_key""", (start, as_of))
        retired = [r["key"] for r in con.execute(
            """update issues set active = false where origin = 'auto' and active
                 and coalesce(last_seen, first_seen, created_at) < %s returning key""", (retire_before,)).fetchall()]
    out.update(rows_out=len(result["new"]) + len(tags), tagged=dict(Counter(k for k, _, _ in tags)),
               moved=sum(1 for _, _, old in tags if old), retired=retired)
    return out

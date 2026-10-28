"""Peta Pernyataan Pejabat (kind 'pejabat', 24 slides 16:9) from the DB, in the shape of
tests/fixtures/reports/pejabat_karhutla_26okt.json. params.issue = an active issue key.

Data = everything since the previous edition of this report: from the data end of the last Peta Pejabat built for
the issue (its data["_edition"], see previous()) to D 07:00 WIB (build_common.edition_end); without one, 24 hours,
or 48 on a Monday (no Sunday edition). The window before it feeds the "perubahan" columns, and statement numbers run
on from that edition (#101.. then #201..). A statement = a story (the same event in several outlets, see stories())
whose headline + snippet has a government official (build_common.officials) or K/L (build_common.institutions)
speaking (a colon, quote marks or a speech verb), or a release on the K/L's own site; it is credited to the official
whenever one of the K/L's officials is named in it. MAS = scores.mas (headline stance x
outlet weight). PRS = scores.prs over the issue's cleaned, labelled comments of the window (scores.load_comments), its
posts and headlines; per official / K/L, scores.for_entities: the comments on posts naming them, those posts, their
issue headlines (* = under 30 comments or 10 headlines). Without labelled comments on the issue PRS is None: PRS,
the PRS x Viral Meter quadrant and the comment pages show "belum terhubung", and PTS = MAS with a PRS weight of 0%
(scores.pts: the PRS weight shrinks with the comment count). Comment pages quote text and likes only (comments are
pseudonymised; no handle is ever stored or shown); their themes are the most frequent words. Officials, K/L and outlets
have no Viral Meter snapshot of their own; theirs is an estimate (*) with score.py's formula, see vm_estimate().
The narrative is deterministic sentences from these numbers; worker.py's writer pass rewrites it later.
"""
import math
import re
from collections import Counter
from datetime import datetime, timedelta
from statistics import median

import psycopg

from ..config import WIB
from ..score import STANCE_CUT, estimate_vm
from . import build_common as b
from . import charts, scores, screenshots

GOV = {"presiden", "kementerian", "kemenko", "lembaga", "aparat", "pemda", "bumn"}  # institutions.type of government
SEJALAN, SELARAS, MENEKAN, NOLABEL = "Sejalan", "Perlu diselaraskan", "Menekan/berbeda arah", "Belum dilabel"
RISK = {MENEKAN: 1.0, SELARAS: 0.6, SEJALAN: 0.3, NOLABEL: 0.3}  # risk = VM K/L x weight (fixture, pj_respons lead)
MAX_STATEMENTS, PER_SPEAKER, MAX_OFFICIALS = 12, 2, 21
MIN_HEADLINES = 10  # an official's PRS / MAS under this many headlines is indicative (*)
NEUTRAL = 5  # |PRS| under this in the viral zone = "garis netral, zona viral" (Peta Pejabat p5)
THEMES = 7  # comment theme bars on a comment page
SPEECH = re.compile(
    r"(?<!\w)(?:kata|ujar|ungkap|mengungkapkan|sebut|menyebut|menyebutkan|tegas|tegaskan|menegaskan|minta|meminta|"
    r"imbau|mengimbau|klaim|mengklaim|akui|mengakui|bantah|membantah|pastikan|memastikan|jelaskan|menjelaskan|"
    r"nyatakan|menyatakan|mengatakan|umumkan|mengumumkan|janji|berjanji|desak|mendesak|dorong|mendorong|tanggapi|"
    r"menanggapi|ingatkan|mengingatkan|soroti|menyoroti|lapor|melaporkan|tetapkan|menetapkan|perintahkan|"
    r"memerintahkan|instruksikan|menginstruksikan|sampaikan|menyampaikan|beberkan|membeberkan|catat|mencatat|buka suara|ajak|mengajak|"
    r"says|said|urges|calls|warns|vows)(?!\w)", re.IGNORECASE)
# verbs that put the speaker after them ("..., kata Kepala BNPB"); "Dorong Pemda ..." makes Pemda the object instead
REPORTING = re.compile(r"(?<!\w)(?:kata|ujar|tutur|ungkap|sebut|tegas|jelas|menurut|said|says)(?:nya)?(?!\w)", re.IGNORECASE)
# story words that say nothing about which event it is (the issue itself, filler)
STORY_STOP = b.STOPWORDS | {"karhutla", "kebakaran", "hutan", "lahan", "penanganan", "tangani", "menangani", "terkait",
                            "pemerintah", "warga", "tengah", "begini", "kini", "video", "titik", "api", "panas", "hotspot",
                            "asap", "kabut", "padam", "pemadaman"}
NUM = r"\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?"
FIGURES = [  # (label, pattern): a number with its unit in a statement, for the official-figures table
    ("Anggaran / bantuan", re.compile(rf"Rp\s?(?:{NUM})\s*(?:ribu|juta|miliar|triliun|M(?!\w)|T(?!\w))?", re.IGNORECASE)),
    ("Luas", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:ribu\s+|juta\s+)?(?:ha|hektare|hektar)(?!\w)", re.IGNORECASE)),
    ("Titik panas / titik api", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:titik(?:\s+(?:api|panas))?|hotspot)(?!\w)", re.IGNORECASE)),
    ("Orang", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:ribu\s+|juta\s+)?(?:orang|jiwa|korban|warga|petugas|relawan|personel|tersangka|individu|siswa|pekerja)(?!\w)", re.IGNORECASE)),
    ("Perusahaan / korporasi", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:perusahaan|korporasi)(?!\w)", re.IGNORECASE)),
    ("Persentase", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:%|persen)", re.IGNORECASE)),
    ("Wilayah", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:provinsi|kabupaten(?:/kota)?|kab/kota|kota|desa|kecamatan)(?!\w)", re.IGNORECASE)),
    ("Tonase", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:ribu\s+|juta\s+)?ton(?!\w)", re.IGNORECASE)),
]
SUBJECTS = [  # (units, words in the same sentence, subject): what a number counts, so 6 dead officers and 243 suspects
    # are separate rows of the figures table; a unit without one of these words is its own subject
    (("Orang", "Perusahaan / korporasi"), re.compile(r"tersangka", re.IGNORECASE), "Tersangka"),
    (("Orang",), re.compile(r"gugur|meninggal|tewas|wafat|korban jiwa", re.IGNORECASE), "Korban jiwa"),
    (("Orang",), re.compile(r"personel|kerahkan|terjunkan|pasukan", re.IGNORECASE), "Personel dikerahkan"),
    (("Orang",), re.compile(r"ISPA|terdampak|mengungsi|sakit|pasien", re.IGNORECASE), "Warga terdampak"),
    (("Luas",), re.compile(r"belum padam", re.IGNORECASE), "Luas belum padam"),
]


def build(con: psycopg.Connection, day: str, params: dict) -> dict:
    ctx = context(con, day, params)
    st = ctx["statements"]
    for s in st:
        s["slide"] = 8 + (s["no"] - 1) // 2  # cover + 6 slides before the first statement slide
    pages = [_ringkasan(ctx), _perubahan(ctx), _vm(ctx), _kuadran(ctx), _posisi(ctx), _daftar(ctx)]
    cards = [_card(ctx, s) for s in st]
    for c, shot in zip(cards, screenshots.headline_shots([(b.direct_url(s["a"]), s["a"]["title"]) for s in st])):
        if shot:
            c["screenshot"] = shot  # else the card keeps its text crop
    n_pages = max(1, math.ceil(len(cards) / 2))
    pages += [_pernyataan(ctx, cards[2 * i:2 * i + 2], i + 1, n_pages) for i in range(n_pages)]
    # riskiest statement per speaker, riskiest first
    risky = sorted({s["who"]["key"]: s for s in sorted(st, key=lambda s: s["risk"])}.values(), key=lambda s: -s["risk"])
    for i in range(2):
        pages += [_komentar(ctx, risky[i] if i < len(risky) else None, i + 1), _respons(ctx, risky[i] if i < len(risky) else None)]
    pages += [_klaster(ctx), _angka(ctx), _divider(ctx), _mas(ctx), _pts(ctx), _arahan(ctx), _sumber(ctx)]
    iss, day = ctx["issue"], ctx["day"]
    top = risky[0]["who"]["label"] if risky else None
    lede = (f"{len(st)} pernyataan pejabat soal {iss['short']} tercatat sejak edisi {ctx['prev_label']}"
            + (f"; {top} paling disorot." if top else ".")
            + (f" Viral Meter isu {charts.num(ctx['snap']['vm'])}" if ctx["snap"] else " Isu ini belum punya Viral Meter di edisi ini")
            + f", MAS isu {_s(ctx['mas'])}."
            + (f" PRS isu {_p(ctx.get('prs'))} dari {ctx.get('prs')['n_comments']} komentar warga." if ctx.get("prs")
               else " PRS belum dihitung karena komentar warga belum terhubung."))
    return {
        "kind": "pejabat", "date": day.isoformat(), "date_label": b.date_label(day), "data_as_of": b.as_of_label(ctx["end"]),
        "classification": "TERBATAS", "title": f"Peta Pernyataan Pejabat {iss['short']}",
        "params": {"issue": re.sub(r"[^\w\s-]+", " ", iss["short"]).strip()},  # names the file (render.filename)
        "cover": {"title": f"Peta Pernyataan Pejabat {iss['short']}", "subtitle": "Rinci per Pernyataan · dengan Analisis Situasi",
                  "lede": b.clip(lede, 350),
                  "data_line": f"Data per {b.date_label(day)}, pukul {ctx['end'].astimezone(WIB):%H.%M} WIB · berita {ctx['window']} · "
                               f"{len(ctx['officials']) + len(ctx['carried'])} pejabat dipetakan",
                  "audience": "Untuk Kepala Bakom dan pimpinan K/L"},
        "pages": pages, "summary": whatsapp(ctx, pages),
        "_summary": lambda d: whatsapp(ctx, d["pages"]),  # writer.write recomposes it from the rewritten arahan
        # what the next edition of this issue's map starts from (previous()): window, numbering, speakers
        "_edition": {"issue": iss["key"], "date": day.isoformat(), "start": ctx["start"].isoformat(),
                     "end": ctx["end"].isoformat(), "series": ctx["series"],
                     "statements": [{"no": s["no"], "key": s["who"]["key"], "kind": s["who"]["kind"], "label": s["who"]["label"],
                                     "name": s["who"]["name"], "abbr": s["who"]["abbr"], "tag": s["who"]["tag"],
                                     "title": s["a"]["title"], "date": _when(s["a"])} for s in st],
                     # PRS of the issue and of each official, the "(dari …)" of the next edition
                     "prs": {"issue": scores.value(ctx.get("prs")),
                             **{o["key"]: scores.value(o.get("reaction")) for o in ctx["officials"] if o.get("reaction")}}},
        "_sumber": b.sources([(iss["name"], ctx["rows"], ctx["posts"])]
                             + [(w["label"], w["issue_rows"], []) for w in ctx["speakers"][:6]]),
    }


# ---------------------------------------------------------------------------- data

def context(con: psycopg.Connection, day: str, params: dict) -> dict:
    meta = b.issues(con)
    key = (params or {}).get("issue")
    if not key:
        raise ValueError("Peta Pernyataan Pejabat butuh satu isu: pilih isu aktif dari daftar.")
    if key not in meta:
        raise ValueError(f"Isu {key!r} tidak dikenal atau tidak aktif; pilih isu aktif dari daftar isu.")
    day = b.as_day(day)
    end = b.edition_end(day)
    prev = previous(con, key, day)
    start = window_start(day, end, prev, (params or {}).get("since"))
    prev_start = min(_dt(prev["start"]), start) if prev else start - timedelta(hours=24)
    every = b.articles(con, prev_start, end)
    now = [a for a in every if a["published_at"] > start]
    rows = [a for a in now if a["issue_key"] == key]
    prev_rows = [a for a in every if a["published_at"] <= start and a["issue_key"] == key]
    types = {r["abbr"]: r["type"] for r in con.execute("select abbr, type from institutions")}
    officials = [o for o in b.officials(con) if types.get(o["institution_abbr"]) in GOV]
    insts = [i for i in b.institutions(con) if types.get(i["abbr"]) in GOV]
    snaps = b.snapshots(con, day)
    ctx = {"day": day, "end": end, "start": start, "issue": {**meta[key], "key": key}, "now": now, "rows": rows, "prev_rows": prev_rows,
           "prev": prev, "series": (prev["series"] + 1) if prev else 1,
           "posts": [p for p in b.social(con, start, end) if p["issue_key"] == key],
           "snaps": snaps, "snap": next((s for s in snaps if s["key"] == key), None),
           "median_vm": round(median(s["vm"] for s in snaps), 1) if snaps else None,
           "weights": scores.outlet_weights(con, end), "vm": vm_context(con, day, now),
           "window": window_label(start, end), "prev_window": window_label(prev_start, start),
           "prev_label": b.short(b.as_day(prev["date"]) if prev else start.astimezone(WIB).date())}
    ctx["mas"] = scores.mas(rows, ctx["weights"])
    ctx["prev_mas"] = scores.mas(prev_rows, ctx["weights"])
    ctx["officials"], ctx["insts"] = entities(ctx, now, officials, insts)
    reaction(con, ctx, officials, insts)
    ctx["statements"] = statements(ctx, officials, insts)
    ctx["speakers"] = list({s["who"]["key"]: s["who"] for s in ctx["statements"]}.values())
    # officials with a statement in the previous edition who are not named in this one stay on the map (posisi)
    named = {o["key"] for o in ctx["officials"]}
    ctx["carried"] = list({x["key"]: x for x in (prev or {}).get("statements", [])
                           if x.get("kind") == "pejabat" and x["key"] not in named}.values())
    return ctx


def reaction(con: psycopg.Connection, ctx: dict, officials: list[dict], insts: list[dict]) -> None:
    """PRS of the issue (ctx.get("prs")) and of each official / K/L (e["reaction"], e["comments"]) from the issue's
    labelled comments of the window; all None when the issue has none (the "belum terhubung" path)."""
    every = scores.load_comments(con, ctx["start"], ctx["end"])
    key = ctx["issue"]["key"]
    comments = [c for c in every or [] if c["issue_key"] == key] or None
    target = scores.prs_settings(con)["per_issue"] if comments else scores.PRS_DEFAULTS["per_issue"]
    ctx["comments"], ctx["prs"] = comments, scores.prs(comments, ctx["posts"], ctx["rows"], target)
    ents = ctx["officials"] + ctx["insts"]
    keys = {e["key"] for e in ents}
    named = [o for o in officials if o["slug"] in keys] + [i for i in insts if i["abbr"] in keys]
    per = scores.for_entities(comments, named, {e["key"]: e["issue_rows"] for e in ents}, ctx["posts"],
                              scores.OFFICIAL_TARGET, MIN_HEADLINES, ctx["rows"])
    on_posts, _ = scores.on_posts_naming(comments, named)
    for e in ents:
        e["reaction"], e["comments"] = per.get(e["key"]), on_posts.get(e["key"], [])
    ctx["prev_prs"] = (ctx["prev"] or {}).get("prs") or {}


def previous(con: psycopg.Connection, key: str, day) -> dict | None:
    """The data["_edition"] of the latest Peta Pejabat of this issue for an earlier date (an on-demand job of
    /laporan or a stored report), None when there is none."""
    row = con.execute(
        """select ed from (select edition_date, created_at, data->'_edition' as ed from report_jobs
                            where kind = 'pejabat' and status = 'done' and edition_date < %(d)s
                           union all
                           select edition_date, created_at, data->'_edition' from generated_reports
                            where kind = 'pejabat' and edition_date < %(d)s) r
           where ed->>'issue' = %(k)s order by edition_date desc, created_at desc limit 1""",
        {"d": day, "k": key}).fetchone()
    return row["ed"] if row and row["ed"] else None


def _dt(v) -> datetime:
    t = v if isinstance(v, datetime) else datetime.fromisoformat(v)
    return t if t.tzinfo else t.replace(tzinfo=WIB)


def window_start(day, end: datetime, prev: dict | None, since=None) -> datetime:
    """Where this edition's news starts: params.since (ISO time, WIB when naive), else the previous edition's data end,
    else 24 hours back, 48 on a Monday (the weekend has no Sunday edition). Always at least an hour before `end`."""
    t = _dt(since) if since else _dt(prev["end"]) if prev else end - timedelta(hours=48 if day.weekday() == 0 else 24)
    return min(t, end - timedelta(hours=1))


def vm_context(con: psycopg.Connection, day, now: list[dict]) -> dict:
    """What vm_estimate needs: the board's largest issue by articles (this edition's snapshot
    provenance, else the window's most-tagged issue), the reference the issues' article component is scaled to."""
    top = con.execute("""select max((provenance->'board_max'->>'articles')::float) as top from issue_snapshots
                         where edition_date = %s""", (day,)).fetchone()
    counts = Counter(a["issue_key"] for a in now if a["issue_key"] and (a["source"] or "").startswith("pipeline:"))
    return {"top": (top or {}).get("top") or max(counts.values(), default=0)}


def vm_estimate(rows: list[dict], v: dict) -> float | None:
    """Viral Meter of a set of articles (an official's, a K/L's, an outlet's) with score.estimate_vm: the article
    component against the board's largest issue (no posts are attributed to them yet). Always an estimate (*)."""
    return estimate_vm(len(rows), v["top"])


def entities(ctx: dict, now: list[dict], officials: list[dict], insts: list[dict]) -> tuple[list[dict], list[dict]]:
    """Government officials and K/L named in the issue's articles, with their issue rows (now and the edition
    before), MAS and estimated Viral Meter (over all their articles of the window). Officials VM desc."""
    w, v = ctx["weights"], ctx["vm"]
    m_now, m_issue, m_prev = (b.mentions(r, officials) for r in (now, ctx["rows"], ctx["prev_rows"]))
    i_now, i_issue, i_prev = (b.mentions(r, insts) for r in (now, ctx["rows"], ctx["prev_rows"]))
    offs = []
    for o in officials:
        rs = m_issue.get(o["slug"])
        if rs:
            offs.append({"key": o["slug"], "kind": "pejabat", "name": o["name"], "label": short_position(o["position"]) or o["name"],
                         "abbr": o["institution_abbr"], "tag": charts.initials(o["name"]), "issue_rows": rs,
                         "prev_rows": m_prev.get(o["slug"], []), "mas": scores.mas(rs, w),
                         "prev_mas": scores.mas(m_prev.get(o["slug"], []), w), "vm": vm_estimate(m_now.get(o["slug"], rs), v)})
    by_inst = b.by(offs, lambda o: o["abbr"])
    kls = []
    for i in insts:
        # a K/L's articles: the ones naming it plus the ones naming its officials
        own = {a["id"]: a for a in i_now.get(i["abbr"], []) + [a for o in by_inst.get(i["abbr"], []) for a in m_now.get(o["key"], [])]}
        rs = {a["id"]: a for a in i_issue.get(i["abbr"], []) + [a for o in by_inst.get(i["abbr"], []) for a in o["issue_rows"]]
              + [a for a in ctx["rows"] if own_site(a, i["pattern"])]}
        prev = {a["id"]: a for a in i_prev.get(i["abbr"], []) + [a for o in by_inst.get(i["abbr"], []) for a in o["prev_rows"]]
                + [a for a in ctx["prev_rows"] if own_site(a, i["pattern"])]}
        if rs:
            kls.append({"key": i["abbr"], "kind": "lembaga", "name": i["name"], "label": i["abbr"], "abbr": i["abbr"],
                        "tag": i["abbr"] if len(i["abbr"]) <= 4 else charts.initials(i["name"]), "issue_rows": list(rs.values()),
                        "prev_rows": list(prev.values()), "mas": scores.mas(list(rs.values()), w),
                        "vm": vm_estimate(list(own.values()) or list(rs.values()), v)})
    vm_desc = lambda e: (-(e["vm"] or 0), -len(e["issue_rows"]), e["label"])
    return sorted(offs, key=vm_desc)[:MAX_OFFICIALS], sorted(kls, key=vm_desc)


def short_position(pos: str | None) -> str | None:
    """"Gubernur Kalimantan Tengah" -> "Gubernur Kalteng" (build_common.REGION), as the reference labels them."""
    m = re.fullmatch(r"((?:Wakil )?(?:Gubernur|Bupati)) (.+)", pos or "")
    return f"{m[1]} {b.REGION[m[2]][0]}" if m and m[2] in b.REGION else pos


def own_site(a: dict, pattern: re.Pattern) -> bool:
    """The article is on the K/L's own site (outlet = its name or abbreviation): a release of that K/L."""
    return bool(a.get("outlet") and pattern.fullmatch(a["outlet"].strip()))


def speaks(a: dict, pattern: re.Pattern) -> int | None:
    """Where the entity (official or K/L name pattern) speaks in the article's title or snippet: it is followed in the
    same clause (no , ; .) by a colon, a quote mark or a speech verb ("Menkes Budi: ...", "BNPB minta ..."), or comes
    right after a speech verb ("..., kata Kepala BNPB"). The position (title first) or None when it does not speak."""
    for off, t in ((0, a["title"]), (1000, a["snippet"] or "")):
        for m in pattern.finditer(t):
            if (re.match(rf"[^,;.]{{0,60}}?(?::|[\"“”]|{SPEECH.pattern})", t[m.end():], re.IGNORECASE)
                    or re.search(rf"{REPORTING.pattern}\s+(?:\w+\s+){{0,2}}$", t[:m.start()], re.IGNORECASE)):
                return off + m.start()
    return None


def direction(a: dict) -> str:
    """Direction of a statement against the government's line. The DB has no such label for live articles (the
    statements table only holds the seeded 20 Okt edition), so it is derived from the headline's stance toward the
    government (articles.stance from Jev, cut at score.py's ±STANCE_CUT) or, without a stance, from
    articles.sentiment: pro -> Sejalan, kontra -> Menekan/berbeda arah, in between -> Perlu diselaraskan."""
    if a.get("stance") is not None:
        s = float(a["stance"])
        return SEJALAN if s >= STANCE_CUT else MENEKAN if s <= -STANCE_CUT else SELARAS
    return {"positif": SEJALAN, "negatif": MENEKAN, "netral": SELARAS}.get(a.get("sentiment") or "", NOLABEL)


def speaker(a: dict, ctx: dict, pat: dict) -> tuple[dict, bool] | None:
    """(speaker, release?) of an article: the official that speaks first in it (speaks()); else the K/L that does,
    credited to its official when one is named in the article (the person, not "BNPB · pernyataan lembaga"); else
    the K/L whose own site published it (a release). None when no government entity speaks."""
    named = lambda e: any(x["id"] == a["id"] for x in e["issue_rows"])
    def first(group):
        cands = [(p, e) for e in group if named(e) and (p := speaks(a, pat[e["key"]])) is not None]
        return min(cands, key=lambda c: c[0])[1] if cands else None
    if o := first(ctx["officials"]):
        return o, False
    if k := first(ctx["insts"]):
        t = b.text(a)
        persons = [(m.start(), o) for o in ctx["officials"] if o["abbr"] == k["abbr"] and named(o)
                   and (m := pat[o["key"]].search(t))]
        return (min(persons, key=lambda c: c[0])[1], False) if persons else (k, False)
    k = next((k for k in ctx["insts"] if own_site(a, pat[k["key"]])), None)
    return (k, True) if k else None


def _stem(w: str) -> str:
    """Crude Indonesian stem for story matching: menyoroti/disoroti/soroti -> sorot, gugurnya -> gugur."""
    w = re.sub(r"(?:nya|kan|an|i)$", "", w) if len(w) > 5 else w
    return re.sub(r"^(?:mem|men|meng|meny|me|di|ber|be|pem|pen|peng|peny|pe|ter)(?=\w{4})", "", w)


def story_words(a: dict, pats: list[re.Pattern]) -> set[str]:
    """The words of a headline that say which event it is: entity names, issue words and stopwords removed."""
    t = a["title"]
    for p in pats:
        t = p.sub(" ", t)
    return {_stem(w) for w in re.findall(r"\d+(?:[.,]\d+)*|[^\W\d_]{3,}", t.lower()) if w not in STORY_STOP}


def same_story(x: set[str], y: set[str]) -> bool:
    """Two headlines tell the same event: at least 2 shared words, and ≥ 34% of the shorter one's words."""
    common = len(x & y)
    return common >= 2 and common / max(1, min(len(x), len(y))) >= 0.34


def stories(items: list[dict], pats: list[re.Pattern]) -> list[list[dict]]:
    """Items (one per article, with "a") grouped into stories, oldest first: an item joins the first story whose
    first article tells the same event (same_story); no chaining, so "Way Kambas" and "Riau" stay apart."""
    out: list[tuple[set[str], list[dict]]] = []
    for it in sorted(items, key=lambda it: it["a"]["published_at"]):
        w = story_words(it["a"], pats)
        story = next((g for seed, g in out if same_story(seed, w)), None)
        if story is None:
            out.append((w, [it]))
        else:
            story.append(it)
    return [g for _, g in out]


def statements(ctx: dict, officials: list[dict], insts: list[dict]) -> list[dict]:
    """Up to 12 statements, at most 2 per speaker, speakers by their riskiest statement. A statement = one story
    (stories(), within one K/L and its officials) of articles with a speaker (speaker()): the same event from several
    outlets is one statement that lists them. Its speaker = the official most of its articles credit, else the K/L;
    its article = the one with a snippet and a direct link first. Numbered on from the previous edition (#101..)."""
    who = {e["key"]: e for e in ctx["officials"] + ctx["insts"]}
    pat = {o["slug"]: o["pattern"] for o in officials} | {i["abbr"]: i["pattern"] for i in insts}
    found = []
    for a in ctx["rows"]:
        if hit := speaker(a, ctx, pat):
            found.append({"who": hit[0], "a": a, "release": hit[1]})
    groups: dict[str, list[dict]] = {}
    for _, items in sorted(b.by(found, lambda f: f["who"]["abbr"] or f["who"]["key"]).items()):
        for story in stories(items, list(pat.values())):
            persons = Counter(f["who"]["key"] for f in story if f["who"]["kind"] == "pejabat")
            e = who[persons.most_common(1)[0][0]] if persons else story[0]["who"]
            mine = [f for f in story if f["who"] is e] or story
            arts = sorted({f["a"]["id"]: f["a"] for f in story}.values(), key=lambda a: a["published_at"])
            a = min(b.top_articles([f["a"] for f in mine], len(mine)), key=lambda a: b.direct_url(a) is None)
            arah = direction(a)
            vm = (who.get(e["abbr"]) or e)["vm"]  # VM K/L = the speaker's institution, else the official's own
            groups.setdefault(e["key"], []).append({
                "who": e, "a": a, "arts": arts, "release": all(f["release"] for f in mine), "arah": arah, "vm": vm,
                "risk": (vm or 0) * RISK[arah],
                "outlets": list(dict.fromkeys(x["outlet"] or "berita" for x in [a] + arts))})
    # officials before K/L-only speakers, then by risk; every speaker's first statement before anyone's second
    order = sorted(groups.values(), key=lambda g: (g[0]["who"]["kind"] != "pejabat", -max(s["risk"] for s in g), -len(g)))
    order = [sorted(g, key=lambda s: (-s["risk"], -len(s["arts"])))[:PER_SPEAKER] for g in order]
    picked = [g[k] for k in range(PER_SPEAKER) for g in order if k < len(g)][:MAX_STATEMENTS]
    keep = {id(s) for s in picked}
    out = [s for g in order for s in g if id(s) in keep]  # a speaker's statements stay side by side
    for i, s in enumerate(out, 1):
        s["no"] = ctx["series"] * 100 + i
    return out


def subject(label: str, part: str) -> str:
    """What a number of unit `label` counts in this sentence (SUBJECTS), else the unit label itself."""
    return next((subj for units, rx, subj in SUBJECTS if label in units and rx.search(part)), label)


def _parts(a: dict) -> list[str]:
    return [a["title"]] + [p for p in re.split(r"(?<=[.!?])\s+", a["snippet"] or "") if p]


def _values(a: dict) -> dict[str, tuple[str, list[str]]]:
    """subject -> (the first sentence of the article that gives it, its numbers there), in FIGURES order."""
    out: dict[str, tuple[str, list[str]]] = {}
    for part in _parts(a):
        for label, rx in FIGURES:
            for m in rx.finditer(part):
                subj = subject(label, part)
                if subj not in out:
                    out[subj] = (part, [])
                if out[subj][0] == part and m.group(0).strip() not in out[subj][1]:
                    out[subj][1].append(m.group(0).strip())
    return out


def figures(st: list[dict], rows: list[dict]) -> list[dict]:
    """One row per subject (SUBJECTS: suspects, dead, area not yet out…) that the statements give a number for: the
    newest statement's numbers ("Terbaru", short), its speaker and outlet, and the other values of that subject in
    the issue's other headlines and snippets. Quoted from the text, never computed."""
    out, seen = [], set()
    for s in sorted(st, key=lambda s: -s["a"]["published_at"].timestamp()):
        a, own = s["a"], {x["id"] for x in s.get("arts", [s["a"]])}
        for subj, (_part, vals) in _values(a).items():
            if subj in seen:
                continue
            seen.add(subj)
            other = Counter()
            for o in rows:
                if o["id"] not in own:
                    for v in _values(o).get(subj, ("", []))[1]:
                        if v.lower() not in {x.lower() for x in vals}:
                            other[(v, o["outlet"] or "berita")] += 1
            selisih = ("Angka lain di berita isu ini: " + "; ".join(f"{v} ({o})" for (v, o), _ in other.most_common(3)) + "."
                       if other else "Tidak ada angka lain untuk hal ini di berita isu ini.")
            out.append({"angka": subj, "terbaru": b.clip(" · ".join(vals), 80),
                        "sumber": b.clip(f"{s['who']['label']} · {a['outlet'] or 'berita'}, {_when(a)}", 60),
                        "selisih": b.clip(selisih, 150)})
    return out[:6]


# ---------------------------------------------------------------------------- formatting

def window_label(start: datetime, end: datetime) -> str:
    s, e = start.astimezone(WIB), end.astimezone(WIB)
    return f"{b.short(s.date())} {s:%H.%M}–{b.short(e.date())} {e:%H.%M} WIB"


def _s(v) -> str:
    """MAS/PRS/PTS text: +12,0 / −3,0 / ±0,0, "—" without data."""
    return "—" if v is None else "±0,0" if v == 0 else charts.snum(v)


def _p(r: dict | None) -> str:
    """PRS text of a scores.prs() result: −39,9 / −2,5* / —."""
    return "—" if not r else _s(r["value"]) + ("*" if r["indicative"] else "")


def quadrant(prs: float, vm: float | None, median_vm: float | None) -> str:
    """Krisis Prioritas / Amplifikasi (viral: VM at or above the median) / Pantau / Peluang; PRS 0 = garis netral."""
    viral = vm is not None and median_vm is not None and vm >= median_vm
    if prs == 0:
        return "garis netral"
    if viral and abs(prs) < NEUTRAL:
        return "garis netral, zona viral"
    return ("Krisis Prioritas" if prs < 0 else "Amplifikasi") if viral else "Pantau" if prs < 0 else "Peluang"


def themes(comments: list[dict], n: int = THEMES) -> list[dict]:
    """Comment themes for the cluster bars: the most frequent words (in >= 2 comments); a comment joins the first
    theme word it holds, the rest is "Lainnya". {label, pct, likes, tone}; tone from the theme's comment classes."""
    words = lambda c: {w for w in re.findall(r"[a-z][a-z-]{3,}", (c.get("text") or "").lower()) if w not in STORY_STOP}
    count = Counter(w for c in comments for w in words(c))
    top = [w for w, k in count.most_common(n - 1) if k >= 2]
    groups: dict[str, list[dict]] = {}
    for c in comments:
        ws = words(c)
        groups.setdefault(next((w for w in top if w in ws), ""), []).append(c)
    out = []
    for w, g in sorted(groups.items(), key=lambda kv: (kv[0] == "", -len(kv[1]))):
        cls = Counter(scores.comment_class(c) for c in g)
        tone = ("pro" if cls["P"] > cls["K"] else "kontra" if cls["K"] >= 0.6 * len(g) else "kontra-soft")
        out.append({"label": f"Menyebut “{w}”" if w else "Lainnya", "pct": round(100 * len(g) / len(comments), 1),
                    "likes": sum(c.get("likes") or 0 for c in g), "tone": tone})
    return out[:n]


def _vm_s(v) -> str:
    return "–" if v is None else f"{charts.num(v)}*"


def _when(a: dict) -> str:
    return b.short(a["published_at"].astimezone(WIB).date())


def _domain(a: dict) -> str:
    return b.host(b.direct_url(a)) or (a["outlet"] or "")  # never the Google News redirect host


def _foot(ctx: dict, src: str) -> str:
    return f"Sumber: {src}. Data per {b.as_of_label(ctx['end'])}."


def _news(ctx: dict) -> str:
    return f"berita daring {ctx['window']} (judul unik)"


def _count_arah(st: list[dict]) -> Counter:
    return Counter(s["arah"] for s in st)


def _kl(e: dict) -> str:
    """The K/L an entity speaks for (an official's institution), the key that dedupes arahan and changes."""
    return e["abbr"] or e["key"]


def _guidance(arah: str, abbr: str) -> str:
    return {SEJALAN: f"Perkuat lewat kanal resmi {abbr}: kutip ulang dengan data dan jam data.",
            SELARAS: f"{abbr} melengkapi dengan angka resmi dan jam data; selaraskan dengan pesan Presiden.",
            MENEKAN: f"{abbr} menyiapkan penjelasan resmi hari ini; selaraskan diksi sebelum bicara lagi.",
            NOLABEL: f"{abbr} memantau pemberitaan lanjutan dan menyiapkan data pendukung."}[arah]


# ---------------------------------------------------------------------------- pages

def _ringkasan(ctx: dict) -> dict:
    st, iss, snap, offs = ctx["statements"], ctx["issue"], ctx["snap"], ctx["officials"]
    c, k = b.counts(ctx["rows"]), _count_arah(st)
    sh = b.shares(c)
    outlets = len({a["outlet"].lower() for a in ctx["rows"] if a["outlet"]})
    risky = sorted(st, key=lambda s: -s["risk"])
    ctx_text = " ".join(f"{s['who']['label']}: “{b.clip(s['a']['title'], 90)}” ({s['a']['outlet'] or 'berita'})." for s in risky[:3])
    points = [{"lead": f"Isu {iss['short']}: Viral Meter {charts.num(snap['vm'])}." if snap else f"Isu {iss['short']}: belum ada Viral Meter.",
               "text": f"{len(ctx['rows'])} judul berita dari {outlets} media dalam 24 jam"
                       + (f"; peringkat {ctx['snaps'].index(snap) + 1} dari {len(ctx['snaps'])} isu, tingkat {snap['tier']}." if snap else ".")},
              {"lead": "Arah redaksi media.",
               "text": f"MAS isu {_s(ctx['mas'])} ({ctx['prev_label']}: {_s(ctx['prev_mas'])}); {charts.pct(sh['pos'])} judul positif, "
                       f"{charts.pct(sh['neg'])} negatif."},
              {"lead": f"{len(st)} pernyataan pejabat tercatat.",
               "text": f"{k[SEJALAN]} sejalan, {k[SELARAS]} perlu diselaraskan, {k[MENEKAN]} menekan/berbeda arah (dari sikap judul berita)."}]
    if offs:
        o = offs[0]
        points.append({"lead": "Pejabat paling viral.",
                       "text": f"{o['label']}: Viral Meter {_vm_s(o['vm'])} (estimasi), {len(o['issue_rows'])} judul isu ini, MAS {_s(o['mas'])}."})
    if ctx.get("prs"):
        r = ctx.get("prs")
        points.append({"lead": f"Reaksi publik: PRS isu {_p(r)}.",
                       "text": f"{r['n_comments']} komentar warga berlabel: {charts.pct(r['split']['kontra'])} kontra, "
                               f"{charts.pct(r['split']['pro'])} pro; {len(ctx['posts'])} unggahan terkait isu."})
    else:
        points.append({"lead": "Reaksi publik belum terukur.",
                       "text": f"{len(ctx['posts'])} unggahan media sosial terkait isu; komentar warga belum ditarik, jadi PRS belum dihitung."})
    seen, arahan = set(), []
    for s in risky:  # one line per K/L: "Kemenkes" and "Menteri Kesehatan" get one arahan
        if _kl(s["who"]) not in seen and len(arahan) < 4:
            seen.add(_kl(s["who"]))
            arahan.append({"lead": f"{b.clip(s['who']['label'], 30)}:", "text": b.clip(_guidance(s["arah"], s["who"]["abbr"] or s["who"]["label"]), 100),
                           "_ctx": b.grounding(s["who"]["issue_rows"], 4, near=s["a"]["title"])})
    title = (f"{risky[0]['who']['label']} paling disorot; {len(st)} pernyataan pejabat soal {iss['short']}" if risky
             else f"Belum ada pernyataan pejabat soal {iss['short']} di edisi ini")
    return {"type": "pj_ringkasan", "eyebrow": f"Ringkasan pimpinan · {b.short(ctx['day'])}", "title": b.clip(title, 90),
            "context": {"title": f"Konteks edisi ({ctx['window']})",
                        "text": b.clip(ctx_text, 370) or "Tidak ada pernyataan pejabat yang terdeteksi di berita isu ini."},
            "points": points[:5], "arahan": {"title": "Arahan Bakom (ringkas)", "items": arahan},
            "footnote": _foot(ctx, f"{_news(ctx)}, unggahan media sosial pada jendela yang sama; * = estimasi")}


def _perubahan(ctx: dict) -> dict:
    """BARU = speakers of this edition that had no statement in the previous one (without a stored previous edition:
    not named in the window before). MENGUAT / MEREDA = headline counts against the window before, one entry per
    K/L (the K/L's count includes its officials'), so "Presiden" and "Presiden RI" never pull both ways."""
    st, prev = ctx["statements"], ctx["prev"]
    kls = {k["key"] for k in ctx["insts"]}
    ents = ctx["insts"] + [o for o in ctx["officials"] if o["abbr"] not in kls]
    before = {x["key"] for x in prev["statements"]} if prev else None
    first: dict[str, dict] = {}
    for s in st:
        first.setdefault(s["who"]["key"], s)
    baru = [s for k, s in first.items() if (k not in before if before is not None else not s["who"]["prev_rows"])]
    delta = lambda e: len(e["issue_rows"]) - len(e["prev_rows"])
    menguat = sorted((e for e in ents if e["prev_rows"] and delta(e) > 0), key=lambda e: -delta(e))
    mereda = sorted((e for e in ents if delta(e) < 0), key=delta)
    item = lambda e: {"title": b.clip(e["label"], 50), "text": b.clip(f"{len(e['prev_rows'])} → {len(e['issue_rows'])} judul berita; MAS {_s(e['mas'])}.", 100)}
    none = [{"title": "Tidak ada", "text": f"Tidak ada perubahan dibanding {ctx['prev_label']}."}]
    cols = [{"label": "BARU", "tone": "teal",
             "items": [{"title": b.clip(s["who"]["label"], 50), "text": b.clip(f"#{s['no']} {s['a']['title']}", 100)}
                       for s in baru[:4]] or none},
            {"label": "MENGUAT", "tone": "red", "items": [item(e) for e in menguat[:3]] or none},
            {"label": "MEREDA", "tone": "gold", "items": [item(e) for e in mereda[:3]] or none}]
    short = ctx["issue"]["short"]
    return {"type": "pj_perubahan", "eyebrow": f"Perubahan dibanding edisi {ctx['prev_label']}",
            "title": b.clip(f"{len(baru)} penutur baru, {len(menguat)} menguat, {len(mereda)} mereda dibanding {ctx['prev_label']}", 90),
            "columns": cols,
            "scores": {"title": "SKOR · −100 kontra s.d. +100 pro",
                       "chips": [{"label": f"PRS isu {short}", "value": _p(ctx.get("prs")),
                                  "note": (f"{_stance(ctx.get('prs')['value'])} · reaksi publik" if ctx.get("prs") else "belum terhubung · komentar warga")
                                  + (f" (dari {_s(ctx['prev_prs']['issue'])})" if ctx.get("prs") and ctx.get("prev_prs", {}).get("issue") is not None else "")},
                                 {"label": f"MAS isu {short}", "value": _s(ctx["mas"]), "note": f"{ctx['prev_label']}: {_s(ctx['prev_mas'])}"}],
                       "cards": [_change_card(ctx, o) for o in ctx["officials"][:3]]},
            "footnote": _foot(ctx, f"{_news(ctx)} dibanding {ctx['prev_window']} (edisi {ctx['prev_label']}); jumlah judul yang "
                                   "menyebut pejabat/K-L, dihitung per K/L")}


def _stance(v: float) -> str:
    return "kontra kuat" if v <= -30 else "cenderung kontra" if v <= -10 else "berimbang" if v < 10 else (
        "cenderung pro" if v < 30 else "pro kuat")


def _change_card(ctx: dict, o: dict) -> dict:
    if o.get("reaction"):
        prev = ctx.get("prev_prs", {}).get(o["key"])
        return {"who": f"{b.clip(o['label'], 28)} · PRS", "value": _p(o.get("reaction")) + (f" (dari {_s(prev)})" if prev is not None else ""),
                "note": f"{o.get('reaction')['n_comments']} komentar warga; MAS {_s(o['mas'])}"}
    return {"who": f"{b.clip(o['label'], 28)} · MAS", "value": f"{_s(o['mas'])} (dari {_s(o['prev_mas'])})",
            "note": f"{len(o['issue_rows'])} judul berita; PRS belum terhubung"}


def _vm(ctx: dict) -> dict:
    offs, kls = ctx["officials"], [k for k in ctx["insts"] if k["vm"] is not None][:12]
    prev_keys = {o["key"] for o in offs if o["prev_rows"]}
    lit = ctx.get("prs") is not None
    cs = lambda r: r["comment_score"] if r else None
    rows = [{"pejabat": b.clip(o["label"], 38),
             "komentar": {"v": cs(o.get("reaction")), "ind": bool(o.get("reaction")) and o.get("reaction")["n_comments"] < 0.6 * scores.OFFICIAL_TARGET},
             "prs": {"v": scores.value(o.get("reaction")), "ind": scores.indicative(o.get("reaction"))},
             "mas": {"v": o["mas"], "ind": len(o["issue_rows"]) < 10}, "vm": {"v": o["vm"] or 0.0, "ind": True},
             "new": o["key"] not in prev_keys} for o in offs]
    hot = [k["label"] for k in kls[:3]]
    return {"type": "pj_vm", "eyebrow": "Viral Meter dan skor per pejabat",
            "title": b.clip(f"{', '.join(hot)} teratas di Viral Meter K/L; " + (_measured_line(offs) if lit else "PRS menunggu data komentar")
                            if hot else "Belum ada K/L yang disebut di berita isu ini", 90),
            "bars": [{"label": k["label"], "vm": k["vm"]} for k in kls],
            "bars_caption": f"Viral Meter 0–100 (estimasi) · {ctx['window']}",
            "bars_note": "Viral Meter K/L estimasi: rumus Viral Meter edisi ini atas berita yang menyebut K/L atau pejabatnya "
                         "(pangsa berita dan jangkauan media; momentum netral). Merah > 72 = siapkan respons.",
            "table_title": f"SKOR PER PEJABAT · {len(rows)} PEJABAT", "columns": ["Pejabat", "Skor komentar", "PRS", "MAS", "VM"],
            "rows": rows,
            "table_note": ("Bacaan: skor komentar = % pro − % kontra (tampil bila ≥5 komentar). PRS = komentar 60%, unggahan 20%, "
                           "judul berita 20%; * = komentar <30 atau berita <10 (indikatif). VM = estimasi. Nama emas = baru "
                           "dibanding edisi sebelumnya." if lit else
                           "Bacaan: skor komentar dan PRS belum terhubung (komentar warga belum ditarik). MAS = arah judul berita "
                           "berbobot media; * = berita <10 (indikatif). VM = estimasi. Nama emas = baru dibanding edisi sebelumnya."),
            "footnote": _foot(ctx, f"{_news(ctx)}; Viral Meter isu dari skor edisi, Viral Meter pejabat dan K/L estimasi")}


def _measured_line(offs: list[dict]) -> str:
    m = [o for o in offs if o.get("reaction") and o.get("reaction")["grade"] == "terukur"]
    neg = sum(o.get("reaction")["value"] < 0 for o in m)
    return (f"{len(m)} pejabat terukur, {neg} dikritik warga" if m else "belum ada pejabat dengan ≥10 komentar warga")


def _kuadran(ctx: dict) -> dict:
    snap = ctx["snap"]
    if ctx.get("prs"):
        return _kuadran_lit(ctx)
    return {"type": "pj_kuadran", "eyebrow": f"Peta kuadran · PRS (Public Reaction Score) × Viral Meter · {len(ctx['officials'])} pejabat",
            "title": "Peta kuadran PRS × Viral Meter menunggu data komentar warga",
            "median_vm": ctx["median_vm"],
            "median_label": f"garis viral {charts.num(ctx['median_vm'])} (median isu hari ini)" if ctx["median_vm"] is not None else "",
            "issue": {"label": f"Isu {ctx['issue']['short']} (topik)", "prs": scores.prs(), "vm": snap["vm"] if snap else None},
            "points": [],  # PRS is None for every official: nothing to place until comments are pulled
            "pending": f"{b.PENDING}: PRS butuh komentar warga yang berlabel sikap, dan komentar belum ditarik. "
                       "Peta kuadran tampil setelah data komentar tersedia; MAS dan Viral Meter per pejabat ada di halaman sebelumnya.",
            "zoom_title": "Perbesaran: Pantau dan Peluang dekat garis netral", "zoom_below_vm": 30,
            "footnote": _foot(ctx, "skor edisi (Viral Meter isu); PRS belum terhubung")}


def _kuadran_lit(ctx: dict) -> dict:
    snap, offs = ctx["snap"], [o for o in ctx["officials"] if o.get("reaction")]
    pts = [{"initials": o["tag"], "label": b.clip(o["label"], 24), "prs": o.get("reaction")["value"], "vm": o["vm"] or 0.0,
            "measured": o.get("reaction")["grade"] == "terukur"} for o in offs]
    krisis = [o["label"] for o in offs if quadrant(o.get("reaction")["value"], o["vm"], ctx["median_vm"]) == "Krisis Prioritas"]
    title = (f"{', '.join(krisis[:3])} masuk Krisis Prioritas" + (f" bersama isu {ctx['issue']['short']}"
             if quadrant(ctx.get("prs")["value"], snap["vm"] if snap else None, ctx["median_vm"]) == "Krisis Prioritas" else "")
             if krisis else f"Tidak ada pejabat di Krisis Prioritas; PRS isu {ctx['issue']['short']} {_p(ctx.get('prs'))}")
    return {"type": "pj_kuadran", "eyebrow": f"Peta kuadran · PRS (Public Reaction Score) × Viral Meter · {len(pts)} pejabat",
            "title": b.clip(title, 90), "median_vm": ctx["median_vm"],
            "median_label": f"garis viral {charts.num(ctx['median_vm'])} (median isu hari ini)" if ctx["median_vm"] is not None else "",
            "issue": {"label": f"Isu {ctx['issue']['short']} (topik)", "prs": ctx.get("prs")["value"],
                      "vm": snap["vm"] if snap else ctx["median_vm"] or 0.0},
            "points": pts, "pending": "",
            "zoom_title": "Perbesaran: Pantau dan Peluang dekat garis netral", "zoom_below_vm": 30,
            "footnote": _foot(ctx, f"PRS isu dan pejabat dari {ctx.get('prs')['n_comments']} komentar warga berlabel (dibersihkan: "
                                   "komentar seragam/bot dikeluarkan), unggahan, dan judul berita; Viral Meter isu dari skor "
                                   "edisi, pejabat estimasi; * = indikatif")}


def _posisi(ctx: dict) -> dict:
    nos = b.by(ctx["statements"], lambda s: s["who"]["key"])
    rows = [{"pejabat": b.clip(f"{o['label']} ({o['tag']})", 40),
             "pernyataan": ", ".join(f"#{s['no']}" for s in nos.get(o["key"], [])) or "tanpa pernyataan",
             "prs": _p(o.get("reaction")), "vm": _vm_s(o["vm"]),
             "kuadran": quadrant(o.get("reaction")["value"], o["vm"], ctx["median_vm"]) if o.get("reaction") else "—",
             "data": o.get("reaction")["grade"] if o.get("reaction") else "judul berita saja",
             "catatan": b.clip(b.top_articles(o["issue_rows"], 1)[0]["title"], 80), "new_point": not o["prev_rows"]}
            for o in ctx["officials"]]
    rows += [{"pejabat": b.clip(f"{x['label']} ({x['tag']})", 40), "pernyataan": f"#{x['no']} ({x['date']})", "prs": "—", "vm": "–",
              "kuadran": "—", "data": "tanpa berita baru", "catatan": b.clip(f"Edisi {ctx['prev_label']}: {x['title']}", 80),
              "new_point": False} for x in ctx["carried"]]
    return {"type": "pj_posisi", "eyebrow": "Posisi semua pejabat",
            "title": b.clip(f"{len(rows)} pejabat disebut; " + (_measured_line(ctx["officials"]) if ctx.get("prs") else
                                                                 "posisi kuadran menunggu PRS dari komentar warga"), 90),
            "columns": ["Pejabat", "Pernyataan", "PRS", "Viral Meter", "Kuadran", "Data warga", "Catatan"], "rows": rows,
            "note": ("Bacaan: ● = baru disebut dibanding edisi sebelumnya. \"terukur\" = ≥10 komentar warga; \"indikatif\" = "
                     "1–9 komentar; PRS tanpa komentar hanya bersandar pada unggahan dan judul berita, sehingga mendekati 0. "
                     "Catatan = judul berita teratas yang menyebut pejabat; bertanggal = pernyataan edisi sebelumnya." if ctx.get("prs") else
                     "Bacaan: ● = baru disebut dibanding edisi sebelumnya. \"judul berita saja\" = belum ada komentar warga; "
                     "PRS dan kuadran tampil setelah komentar ditarik. Catatan = judul berita teratas yang menyebut pejabat; "
                     "bertanggal = pernyataan edisi sebelumnya yang masih dalam lingkup."),
            "footnote": _foot(ctx, f"{_news(ctx)}; nomor pernyataan merujuk edisi ini"
                                   + (f" dan edisi {ctx['prev_label']}" if ctx["prev"] else ""))}


def _daftar(ctx: dict) -> dict:
    st, k = ctx["statements"], _count_arah(ctx["statements"])
    rows = [{"no": s["no"], "penutur": b.clip(_penutur(s), 48),
             "inti": b.clip(s["a"]["title"] + (f" (+{len(s['outlets']) - 1} media)" if len(s["outlets"]) > 1 else ""), 100), "arah": s["arah"], "vm": _vm_s(s["vm"]), "page": s["slide"]} for s in st]
    return {"type": "pj_daftar", "eyebrow": f"Pernyataan {ctx['window']}",
            "title": b.clip(f"{len(st)} pernyataan kunci: {k[SEJALAN]} sejalan, {k[SELARAS]} perlu diselaraskan, {k[MENEKAN]} menekan", 90),
            "columns": ["#", "Penutur", "Inti", "Arah", "VM K/L", "Hlm"], "rows": rows,
            "footnote": _foot(ctx, f"{_news(ctx)}; \"Arah\" dari sikap judul berita terhadap pemerintah (label Jev); "
                                   "VM K/L = Viral Meter lembaga penutur (estimasi)")}


def _penutur(s: dict) -> str:
    w = s["who"]
    if w["kind"] == "pejabat":
        return f"{w['name']} · {w['label']}"
    return f"{w['name']} · {'rilis resmi' if s.get('release') else 'pernyataan lembaga'}"


def _dates(s: dict) -> str:
    """'25 Okt' or '24–25 Okt': the days the story's articles were published."""
    days = sorted({a["published_at"].astimezone(WIB).date() for a in s.get("arts", [s["a"]])})
    return b.short(days[0]) if len(days) == 1 else b.span(days[0], days[-1])


def _card(ctx: dict, s: dict) -> dict:
    who, a = s["who"], s["a"]
    c = b.counts(who["issue_rows"])
    kind = "rilis resmi" if s.get("release") else "pernyataan lembaga"
    role = f"{who['label']} · {_dates(s)}" if who["kind"] == "pejabat" else f"{kind} · {_dates(s)}"
    domain = _domain(a)
    more = [o for o in s.get("outlets", []) if o != (a["outlet"] or "berita")]
    return {"also": b.clip("juga " + ", ".join(more[:4]) + (f" +{len(more) - 4}" if len(more) > 4 else ""), 70) if more else "",
            "no": s["no"], "label": who["label"], "tag": who["tag"], "name": b.clip(who["name"], 46), "role": b.clip(role, 60), "arah": s["arah"],
            "vm": _vm_s(s["vm"]), "text": b.clip(a["snippet"] or a["title"], 300), "headline": b.clip(a["title"], 140),
            "outlet": a["outlet"] or "berita",
            "domain": "" if domain.lower() == (a["outlet"] or "").lower() else domain,  # never "Antara · Antara"
            "positif": b.clip(f"{c['pos']} dari {c['n']} judul isu ini yang menyebut {b.clip(who['label'], 28)} bernada positif.", 90),
            "negatif": b.clip(f"{c['neg']} dari {c['n']} judul bernada negatif. " + (
                f"Komentar warga: PRS {_p(who.get('reaction'))} ({who.get('reaction')['n_comments']} komentar)." if who.get("reaction")
                else "Reaksi komentar warga belum terhubung."), 130),
            "arahan": b.clip(_guidance(s["arah"], who["abbr"] or who["label"]), 130),
            "_ctx": b.grounding(who["issue_rows"], 5, near=a["title"])}


def _pernyataan(ctx: dict, cards: list[dict], i: int, n: int) -> dict:
    names = list(dict.fromkeys(c["label"] for c in cards))
    title = f"{' dan '.join(names)}: {cards[0]['headline']}" if cards else "Belum ada pernyataan pejabat di edisi ini"
    return {"type": "pj_pernyataan", "eyebrow": f"Pernyataan · {i}/{n}", "title": b.clip(title, 90), "cards": cards,
            "footnote": _foot(ctx, f"{_news(ctx)}; " + ("tangkapan layar = laman berita saat laporan dibuat, potongan teks bila "
                                   "laman tak dapat diambil" if any(c.get("screenshot") for c in cards) else
                                   "potongan teks = judul berita (tangkapan layar belum diambil)")
                                   + "; arah dari sikap judul, dampak dari sentimen judul yang menyebut penutur")}


def _komentar(ctx: dict, s: dict | None, i: int) -> dict:
    who = s["who"]["label"] if s else "—"
    trigger = (f"#{s['no']} {who}: {b.clip(s['a']['title'], 140)} ({s['a']['outlet'] or 'berita'}, {_when(s['a'])})." if s
               else "Tidak ada pernyataan di edisi ini.")
    cs = (s["who"].get("comments") or []) if s and ctx.get("prs") else []
    if cs:
        r = scores.prs(cs)
        top = scores.top_comments(cs, 8, per_post=8)  # one trigger post usually carries them all
        pro = next((c for c in sorted(cs, key=lambda c: -(c.get("likes") or 0)) if scores.comment_class(c) == "P"), None)
        sp = r["split"]
        when = lambda c: f"{c['published_at'].astimezone(WIB):%d} {b.MON[c['published_at'].astimezone(WIB).month - 1]} " \
                         f"{c['published_at'].astimezone(WIB):%H:%M} WIB" if c.get("published_at") else ""
        return {"type": "pj_komentar", "eyebrow": f"Analisis komentar teratas · {i}/2",
                "title": b.clip(f"Risiko #{i} · {who}: {charts.pct(sp['kontra'])} komentar kontra, skor komentar {_s(r['components']['C'])}", 90),
                "trigger": trigger + f" Komentar = balasan publik pada unggahan yang menyebut {who}.",
                "clusters": themes(cs), "split": {**sp, "skor": r["components"]["C"]},
                "pro_quote": f"\"{b.clip(pro['text'], 160)}\" ({pro['likes']} suka)" if pro else "tidak ada komentar pro.",
                "comments": [{"likes": c["likes"], "replies": "–", "when": when(c), "text": b.clip(c["text"], 200)} for c in top],
                "footnote": _foot(ctx, f"{len(cs)} komentar publik berlabel pada unggahan yang menyebut {who}, {ctx['window']}; "
                                       "komentar seragam/terindikasi bot dikeluarkan; tema = kata yang paling sering muncul; "
                                       "akun tidak ditampilkan")}
    return {"type": "pj_komentar", "eyebrow": f"Analisis komentar teratas · {i}/2",
            "title": b.clip(f"Risiko #{i} · {who}: komentar warga belum terhubung" if s else f"Risiko #{i} · belum ada pernyataan", 90),
            "trigger": trigger, "clusters": [], "split": None, "pro_quote": "", "comments": [],
            "pending": f"{b.PENDING}: komentar warga belum ditarik, jadi klaster tema, pro vs kontra, dan komentar teratas belum ada.",
            "footnote": _foot(ctx, "komentar publik belum terhubung (penarikan komentar belum berjalan)")}


def _respons(ctx: dict, s: dict | None) -> dict:
    lead = (f"risiko = Viral Meter K/L × bobot arah pesan (menekan 1,0; perlu diselaraskan 0,6; sejalan 0,3). "
            f"#{s['no']} {s['who']['label']}: {charts.num(s['risk'])}." if s else "belum ada pernyataan di edisi ini.")
    abbr = (s["who"]["abbr"] or s["who"]["label"]) if s else "K/L"
    return {"type": "pj_respons", "eyebrow": "Analisis komentar teratas · lanjutan",
            "title": b.clip(f"{s['who']['label']}: tuntutan publik menunggu data komentar" if s else "Tuntutan publik menunggu data komentar", 90),
            "lead_label": "Kenapa pernyataan ini:" if s else "Catatan:", "lead": lead, "tuntutan": [], "kontra": [],
            "kontra_note": "Prakiraan kontra-narasi disusun dari tema komentar; belum ada komentar.", "replies": [],
            "pending": b.PENDING,
            "do": b.clip(f"{abbr} menyampaikan data resmi dengan jam data; jawab pertanyaan yang muncul di berita.", 160),
            "dont": "Mengulang pernyataan tanpa data baru.",
            "bingkai": "Data resmi dulu, lalu langkah yang bisa dicek warga.",
            "footnote": _foot(ctx, f"{_news(ctx)}; komentar publik belum terhubung")}


def _klaster(ctx: dict) -> dict:
    kls = sorted(ctx["insts"], key=lambda k: -len(k["issue_rows"]))[:4]
    tone = lambda v: "navy" if v is None else "teal" if v >= 10 else "red" if v <= -10 else "gold"
    clusters = [{"title": b.clip(k["name"], 44), "tone": tone(k["mas"]), "status": f"{len(k['issue_rows'])} judul · MAS {_s(k['mas'])}",
                 "items": [b.clip(a["title"], 90) for a in b.top_articles(k["issue_rows"], 3)]} for k in kls]
    title = (f"{kls[0]['label']} paling banyak diberitakan; {len(ctx['insts'])} K/L disebut soal {ctx['issue']['short']}" if kls
             else f"Belum ada K/L yang disebut soal {ctx['issue']['short']}")
    return {"type": "pj_klaster", "eyebrow": f"Peta klaster K/L · {b.short(ctx['day'])}", "title": b.clip(title, 90),
            "clusters": clusters, "footnote": _foot(ctx, f"{_news(ctx)} yang menyebut K/L atau pejabatnya; MAS = arah judul berbobot media")}


def _angka(ctx: dict) -> dict:
    rows = figures(ctx["statements"], ctx["rows"]) or [
        {"angka": "Belum ada angka", "terbaru": "Pernyataan di edisi ini tidak memuat angka dengan satuan.", "sumber": "—", "selisih": "—"}]
    return {"type": "pj_angka", "eyebrow": "Angka dalam pernyataan dan selisih",
            "title": b.clip(f"{len(rows)} angka disebut dalam pernyataan; pakai angka resmi dengan jam data" if rows[0]["sumber"] != "—"
                            else "Pernyataan edisi ini belum memuat angka resmi", 90),
            "columns": ["Angka", "Terbaru (dalam pernyataan)", "Sumber", "Selisih yang beredar"], "rows": rows,
            "arahan": "satu lembar angka harian per K/L penanggung jawab, selalu dengan jam data dan definisi; samakan angka sebelum dikutip.",
            "footnote": _foot(ctx, f"judul dan cuplikan {_news(ctx)}; angka dikutip apa adanya dari teks berita")}


def _divider(ctx: dict) -> dict:
    return {"type": "pj_divider", "eyebrow": "", "title": "Analisis Situasi",
            "lead": f"Tiga cara membaca persepsi {ctx['issue']['short']} hari ini:",
            "items": [{"term": "MAS (Media Agenda Score)", "text": "Ke mana arah redaksi kanal berita: mendukung atau mengkritik pemerintah."},
                      {"term": "PRS (Public Reaction Score)", "text": "Bagaimana warga bereaksi terhadap pejabat, dari komentar"
                       + (f" (PRS isu {_p(ctx.get('prs'))})." if ctx.get("prs") else " (belum terhubung).")},
                      {"term": "PTS (Perception Total Score)", "text": "Gabungan keduanya: separuh dari media, separuh dari publik."}]}


def _mas(ctx: dict) -> dict:
    g, every = b.by(ctx["rows"], lambda a: a["outlet"]), b.by(ctx["now"], lambda a: a["outlet"])
    pts = []
    for outlet, rs in sorted(g.items(), key=lambda kv: -len(kv[1]))[:20]:
        m = scores.mas(rs, ctx["weights"])
        if m is not None and len(rs) >= 2:
            pts.append({"label": outlet, "mas": m, "vm": vm_estimate(every[outlet], ctx["vm"]) or 0.0, "judul": len(rs)})
    lo = min([-60] + [math.floor(p["mas"] / 20) * 20 for p in pts])
    hi = max([80] + [math.ceil(p["mas"] / 20) * 20 for p in pts])
    critical = sorted((p for p in pts if p["mas"] <= -10), key=lambda p: p["mas"])
    findings = ([f"{pts[0]['label']} paling banyak memberitakan ({pts[0]['judul']} judul, MAS {_s(pts[0]['mas'])})."] if pts else []) + [
        ("Kanal paling kritis: " + ", ".join(f"{p['label']} ({_s(p['mas'])})" for p in critical[:3]) + ".") if critical
        else "Tidak ada kanal dengan MAS ≤ −10 di isu ini."]
    title = (f"{pts[0]['label']} paling banyak memberitakan; "
             + (f"{len(critical)} kanal cenderung kritis" if critical else "tidak ada kanal yang cenderung kritis") if pts
             else "Belum ada kanal dengan cukup judul berlabel")
    return {"type": "pj_mas", "eyebrow": "MAS (Media Agenda Score) · sudut pandang media dan agendanya", "title": b.clip(title, 90),
            "points": pts, "x_range": [lo, hi], "median_vm": ctx["median_vm"],
            "median_label": f"garis viral {charts.num(ctx['median_vm'])} (median isu hari ini)" if ctx["median_vm"] is not None else "",
            "reading": {"title": "Cara membaca",
                        "text": "MAS = rata-rata sikap judul berita terhadap pemerintah, dari −100 (kritis) sampai +100 (mendukung), "
                                "berbobot pangsa berita media dalam 30 hari. Makin tinggi titiknya, makin viral kanal itu (estimasi "
                                "dari volume judul). Besar titik = jumlah judul."},
            "findings_title": "Temuan", "findings": [b.clip(f, 140) for f in findings],
            "conclusion": b.clip(f"Artinya: MAS isu {ctx['issue']['short']} {_s(ctx['mas'])} dari {len(ctx['rows'])} judul di "
                                 f"{len(g)} kanal; {len(pts)} kanal dengan ≥2 judul berlabel dipetakan.", 160),
            "footnote": _foot(ctx, f"{_news(ctx)}, kanal dengan ≥2 judul; Viral Meter kanal = estimasi dari volume judul kanal di seluruh edisi")}


def _pts(ctx: dict) -> dict:
    def row(o: dict) -> dict:
        t = scores.pts(float(o["mas"]), o.get("reaction"))
        return {"pejabat": b.clip(o["label"], 34), "initials": o["tag"], "mas": float(o["mas"]), "prs": scores.value(o.get("reaction")),
                "bobot": f"{round(100 * t['weight'])}%" if t else "0%", "pts": t["value"] if t else float(o["mas"]),
                "pts_ind": t["indicative"] if t else True,
                "prev": None if o["prev_mas"] is None else float(o["prev_mas"]), "prev_ind": True, "new": not o["prev_rows"]}

    lit = ctx.get("prs") is not None
    rows = sorted((row(o) for o in ctx["officials"] if o["mas"] is not None), key=lambda r: -r["pts"])
    title = (f"{rows[0]['pejabat']} tertinggi, {rows[-1]['pejabat']} terendah" + ("" if lit else " dari judul berita")
             if len(rows) > 1 else "PTS per pejabat" + ("" if lit else " dari judul berita"))
    return {"type": "pj_pts", "eyebrow": "PTS (Perception Total Score) · gabungan media dan publik", "title": b.clip(title, 90),
            "columns": ["Pejabat", "MAS", "PRS", "Bobot PRS", "PTS", ctx["prev_label"]], "rows": rows,
            "axis_label": "PTS (Perception Total Score): −100 s.d. +100",
            "note": ("Cara membaca: PTS = separuh MAS pejabat dan separuh PRS. Komentar warga <30: bobot PRS dikurangi, sisanya "
                     "ke MAS (*). Kolom tanggal = MAS edisi sebelumnya. Nama emas = baru di edisi ini." if lit else
                     "Cara membaca: PTS = separuh MAS pejabat dan separuh PRS. PRS belum terhubung (komentar warga belum ditarik), "
                     "jadi bobot PRS 0% dan PTS = MAS (*). Kolom tanggal = MAS edisi sebelumnya. Nama emas = baru di edisi ini."),
            "footnote": _foot(ctx, f"judul {_news(ctx)} yang menyebut pejabat" + (" dan komentar warga berlabel" if lit else "")
                                   + "; MAS = arah judul berbobot media")}


def _arahan(ctx: dict) -> dict:
    rows, seen = [], set()
    for s in sorted(ctx["statements"], key=lambda s: -s["risk"]):
        if _kl(s["who"]) in seen:
            continue
        seen.add(_kl(s["who"]))
        kapan = "Hari ini" if s["arah"] == MENEKAN or (s["vm"] or 0) > 72 else "≤ 24 jam" if s["arah"] == SELARAS else "Pekan ini"
        rows.append({"pejabat": b.clip(s["who"]["label"], 34), "arahan": b.clip(_guidance(s["arah"], s["who"]["abbr"] or s["who"]["label"]), 130),
                     "kapan": kapan, "_ctx": b.grounding(s["who"]["issue_rows"], 4, near=s["a"]["title"])})
    return {"type": "pj_arahan", "eyebrow": "Arahan per pejabat",
            "title": b.clip(f"Arahan untuk {len(rows)} penutur; " + (f"{today} perlu bertindak hari ini" if (today := sum(r["kapan"] == "Hari ini" for r in rows))
                            else "tidak ada yang mendesak hari ini"), 90),
            "columns": ["Pejabat", "Arahan singkat", "Kapan"], "rows": rows[:12],
            "footnote": _foot(ctx, "analisis Bakom atas pernyataan di edisi ini; urutan = risiko (Viral Meter K/L × arah pesan)")}


def _sumber(ctx: dict) -> dict:
    st = ctx["statements"]
    outlets = len({a["outlet"].lower() for a in ctx["rows"] if a["outlet"]})
    return {"type": "pj_sumber", "eyebrow": "Sumber",
            "title": f"Artikel berita yang dikutip di edisi ini ({ctx['window']})",
            "items": [{"no": s["no"], "outlet": b.clip(" · ".join(s.get("outlets") or [s["a"]["outlet"] or "berita"]), 60),
                       "text": b.clip(s["a"]["title"], 100),
                       "url": s["a"]["url"] or ""} for s in st],
            "data": f"Data: {_news(ctx)}: {len(ctx['rows'])} judul isu {ctx['issue']['short']} dari {outlets} media; "
                    f"{len(ctx['posts'])} unggahan media sosial pada jendela yang sama. Arah pernyataan dari label sikap judul "
                    "(Jev). Viral Meter pejabat, K/L, dan kanal = estimasi dengan rumus Viral Meter edisi ini (momentum netral), "
                    "bertanda *. " + (f"PRS dari {ctx.get('prs')['n_comments']} komentar warga berlabel (dibersihkan), unggahan, dan "
                                      "judul berita; akun warga tidak ditampilkan." if ctx.get("prs") else
                                      "PRS dan komentar warga belum terhubung.") + " Semua waktu WIB."}


# ---------------------------------------------------------------------------- WhatsApp text

def whatsapp(ctx: dict, pages: list[dict]) -> str:
    """The WhatsApp text sent with the PDF (worker.summary), after the Peta Pejabat part of the reference messages:
    what changed since the previous edition, the officials who spoke grouped by direction, and the arahan. The
    reference also groups officials by PRS x Viral Meter quadrant: one "belum terhubung" line while the issue has no
    labelled comments."""
    iss, st, snap = ctx["issue"], ctx["statements"], ctx["snap"]
    page = {p["type"]: p for p in pages}
    end = ctx["end"].astimezone(WIB)
    nos = sorted(s["no"] for s in st)
    out = [f"PETA PERNYATAAN PEJABAT {iss['short'].upper()}",
           f"{b.date_label(ctx['day'])} · data per {end:%H.%M} WIB (berita {ctx['window']})", "",
           f"Yang berubah dari edisi {ctx['prev_label']}",
           f"•⁠  ⁠{len(st)} pernyataan kunci" + (f" (#{nos[0]}–#{nos[-1]})" if nos else "")
           + f" dari {len(ctx['speakers'])} penutur; {len(ctx['officials']) + len(ctx['carried'])} pejabat dipetakan."]
    cols = {c["label"]: [i for i in c["items"] if i["title"] != "Tidak ada"] for c in page["pj_perubahan"]["columns"]}
    if cols["BARU"]:
        out.append("•⁠  ⁠Penutur baru: " + ", ".join(i["title"] for i in cols["BARU"]) + ".")
    for label, name in (("MENGUAT", "Makin banyak diberitakan"), ("MEREDA", "Mereda")):
        if cols[label]:
            out.append(f"•⁠  ⁠{name}: " + "; ".join(f"{i['title']} ({i['text'].split(';')[0]})" for i in cols[label]) + ".")
    out.append(f"•⁠  ⁠MAS (Media Agenda Score) isu {_s(ctx['mas'])} ({ctx['prev_label']}: {_s(ctx['prev_mas'])})"
               + (f"; Viral Meter isu {charts.num(snap['vm'])}." if snap else "."))
    for arah in (MENEKAN, SELARAS, SEJALAN, NOLABEL):
        by_who = b.by([s for s in st if s["arah"] == arah], lambda s: s["who"]["key"])
        if by_who:
            out += ["", arah]
            out += [f"•⁠  ⁠{g[0]['who']['label']} ({', '.join('#' + str(s['no']) for s in g)}): {b.clip(g[0]['a']['title'], 110)}"
                    for g in by_who.values()]
    if ctx.get("prs") is None:
        out += ["", "Peta kuadran PRS (Public Reaction Score) × Viral Meter: belum terhubung (komentar warga belum ditarik)."]
    else:
        out += ["", f"Peta kuadran PRS (Public Reaction Score) × Viral Meter · PRS isu {_p(ctx.get('prs'))}"]
        by_q = b.by([o for o in ctx["officials"] if o.get("reaction")],
                    lambda o: quadrant(o.get("reaction")["value"], o["vm"], ctx["median_vm"]))
        for q in ("Krisis Prioritas", "Amplifikasi", "Pantau", "Peluang"):
            if by_q.get(q):
                out.append(f"•⁠  ⁠{q}: " + ", ".join(f"{o['label']} ({_p(o.get('reaction'))})" for o in by_q[q][:5]) + ".")
    rows = page["pj_arahan"]["rows"][:4]
    if rows:
        out += ["", "Arahan"] + [f"{r['pejabat']}: {r['arahan'].rstrip('.')} ({r['kapan'].lower()})." for r in rows]
    return "\n".join(out)

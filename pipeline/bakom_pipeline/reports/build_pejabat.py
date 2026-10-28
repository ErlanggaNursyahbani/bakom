"""Peta Pernyataan Pejabat (kind 'pejabat', 24 slides 16:9) from the DB, in the shape of
tests/fixtures/reports/pejabat_karhutla_26okt.json. params.issue = an active issue key.

Data = the closed edition: articles and posts of D-1 07:00 -> D 07:00 WIB (build_common.edition_end), the edition
before it for the "perubahan" columns. A statement = an article of the issue whose title + snippet names a
government official (build_common.officials, by name) or, failing that, a government K/L (build_common.institutions)
and reads as speech (a colon in the title, quote marks or a speech verb). MAS = scores.mas (headline stance x
outlet weight). PRS needs stance-labelled comments, which do not exist yet (no Apify comment pull): scores.prs() is
None, so PRS, the PRS x Viral Meter quadrant and the comment clusters show "belum terhubung", and PTS = MAS with a
PRS weight of 0% (the fixture's own rule: the PRS weight shrinks with the comment count). Officials, K/L and outlets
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
from ..score import DEFAULT_CAL, STANCE_CUT, compute_vm, log_range
from . import build_common as b
from . import charts, scores, screenshots

GOV = {"presiden", "kementerian", "kemenko", "lembaga", "aparat", "pemda", "bumn"}  # institutions.type of government
SEJALAN, SELARAS, MENEKAN, NOLABEL = "Sejalan", "Perlu diselaraskan", "Menekan/berbeda arah", "Belum dilabel"
RISK = {MENEKAN: 1.0, SELARAS: 0.6, SEJALAN: 0.3, NOLABEL: 0.3}  # risk = VM K/L x weight (fixture, pj_respons lead)
MAX_STATEMENTS, PER_SPEAKER, MAX_OFFICIALS = 12, 2, 21
SPEECH = re.compile(
    r"(?<!\w)(?:kata|ujar|ungkap|mengungkapkan|sebut|menyebut|menyebutkan|tegas|tegaskan|menegaskan|minta|meminta|"
    r"imbau|mengimbau|klaim|mengklaim|akui|mengakui|bantah|membantah|pastikan|memastikan|jelaskan|menjelaskan|"
    r"nyatakan|menyatakan|mengatakan|umumkan|mengumumkan|janji|berjanji|desak|mendesak|dorong|mendorong|tanggapi|"
    r"menanggapi|ingatkan|mengingatkan|soroti|menyoroti|lapor|melaporkan|tetapkan|menetapkan|perintahkan|"
    r"memerintahkan|instruksikan|menginstruksikan|sampaikan|menyampaikan|beberkan|membeberkan|"
    r"says|said|urges|calls|warns|vows)(?!\w)", re.IGNORECASE)
NUM = r"\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?"
FIGURES = [  # (label, pattern): a number with its unit in a statement, for the official-figures table
    ("Anggaran / bantuan", re.compile(rf"Rp\s?(?:{NUM})\s*(?:ribu|juta|miliar|triliun)?", re.IGNORECASE)),
    ("Luas", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:ribu\s+|juta\s+)?(?:ha|hektare|hektar)(?!\w)", re.IGNORECASE)),
    ("Titik panas / titik api", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:titik(?:\s+(?:api|panas))?|hotspot)(?!\w)", re.IGNORECASE)),
    ("Orang", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:ribu\s+|juta\s+)?(?:orang|jiwa|korban|warga|petugas|tersangka|individu|siswa|pekerja)(?!\w)", re.IGNORECASE)),
    ("Perusahaan / korporasi", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:perusahaan|korporasi)(?!\w)", re.IGNORECASE)),
    ("Persentase", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:%|persen)", re.IGNORECASE)),
    ("Wilayah", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:provinsi|kabupaten(?:/kota)?|kab/kota|kota|desa|kecamatan)(?!\w)", re.IGNORECASE)),
    ("Tonase", re.compile(rf"(?<![\w.,])(?:{NUM})\s*(?:ribu\s+|juta\s+)?ton(?!\w)", re.IGNORECASE)),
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
    lede = (f"{len(st)} pernyataan pejabat soal {iss['short']} tercatat dalam 24 jam terakhir"
            + (f"; {top} paling disorot." if top else ".")
            + (f" Viral Meter isu {charts.num(ctx['snap']['vm'])}" if ctx["snap"] else " Isu ini belum punya Viral Meter di edisi ini")
            + f", MAS isu {_s(ctx['mas'])}. PRS belum dihitung karena komentar warga belum terhubung.")
    return {
        "kind": "pejabat", "date": day.isoformat(), "date_label": b.date_label(day), "data_as_of": b.as_of_label(ctx["end"]),
        "classification": "TERBATAS", "title": f"Peta Pernyataan Pejabat {iss['short']}",
        "params": {"issue": re.sub(r"[^\w\s-]+", " ", iss["short"]).strip()},  # names the file (render.filename)
        "cover": {"title": f"Peta Pernyataan Pejabat {iss['short']}", "subtitle": "Rinci per Pernyataan · dengan Analisis Situasi",
                  "lede": b.clip(lede, 350),
                  "data_line": f"Data per {b.date_label(day)}, pukul {ctx['end'].astimezone(WIB):%H.%M} WIB · berita {ctx['window']} · "
                               f"{len(ctx['officials'])} pejabat dipetakan",
                  "audience": "Untuk Kepala Bakom dan pimpinan K/L"},
        "pages": pages,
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
    start, prev_start = end - timedelta(hours=24), end - timedelta(hours=48)
    every = b.articles(con, prev_start, end)
    now = [a for a in every if a["published_at"] > start]
    rows = [a for a in now if a["issue_key"] == key]
    prev_rows = [a for a in every if a["published_at"] <= start and a["issue_key"] == key]
    types = {r["abbr"]: r["type"] for r in con.execute("select abbr, type from institutions")}
    officials = [o for o in b.officials(con) if types.get(o["institution_abbr"]) in GOV]
    insts = [i for i in b.institutions(con) if types.get(i["abbr"]) in GOV]
    snaps = b.snapshots(con, day)
    ctx = {"day": day, "end": end, "start": start, "issue": {**meta[key], "key": key}, "now": now, "rows": rows, "prev_rows": prev_rows,
           "posts": [p for p in b.social(con, start, end) if p["issue_key"] == key],
           "snaps": snaps, "snap": next((s for s in snaps if s["key"] == key), None),
           "median_vm": round(median(s["vm"] for s in snaps), 1) if snaps else None,
           "weights": scores.outlet_weights(con, end), "vm": vm_context(con, day, now),
           "window": window_label(start, end), "prev_label": b.short(day - timedelta(days=1))}
    ctx["mas"] = scores.mas(rows, ctx["weights"])
    ctx["prev_mas"] = scores.mas(prev_rows, ctx["weights"])
    ctx["officials"], ctx["insts"] = entities(ctx, now, officials, insts)
    ctx["statements"] = statements(ctx, officials, insts)
    ctx["speakers"] = list({s["who"]["key"]: s["who"] for s in ctx["statements"]}.values())
    return ctx


def vm_context(con: psycopg.Connection, day, now: list[dict]) -> dict:
    """What vm_estimate needs: the calibration, this edition's reference ranges (issue snapshot provenance) and the
    window's issue-tagged pipeline articles and outlets (score.py's denominators)."""
    cal_row = con.execute("select value from settings where key = 'viral_calibration'").fetchone()
    cal = {**DEFAULT_CAL, **(cal_row["value"] if cal_row else {})}
    ref = con.execute("""select provenance->'refs' as refs from issue_snapshots
                         where edition_date = %s and provenance ? 'refs' limit 1""", (day,)).fetchone()
    refs = (ref or {}).get("refs") or {k: cal[k]["fallback"] for k in ("share", "reach")}
    tagged = [a for a in now if a["issue_key"] and (a["source"] or "").startswith("pipeline:")]
    return {"cal": cal, "refs": refs, "total": len(tagged), "outlets": len({a["outlet"].lower() for a in tagged if a["outlet"]})}


def vm_estimate(rows: list[dict], v: dict) -> float | None:
    """Viral Meter of a set of articles (an official's, a K/L's, an outlet's) with score.py's formula and this
    edition's calibration: share of the window's issue-tagged articles and reach over their outlets, momentum
    neutral (50, as score.py scores an issue without a baseline), no trigger bonus. Always an estimate (*)."""
    if not rows or not v["total"] or not v["outlets"]:
        return None
    cal, refs = v["cal"], v["refs"]
    share = len(rows) / v["total"]
    reach = len({a["outlet"].lower() for a in rows if a["outlet"]}) / v["outlets"]
    vi = cal["wArticles"] * log_range(share, *refs["share"]) + (1 - cal["wArticles"]) * log_range(reach, *refs["reach"])
    return compute_vm(vi, 50.0, 0.0, cal)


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
            offs.append({"key": o["slug"], "kind": "pejabat", "name": o["name"], "label": o["position"] or o["name"],
                         "abbr": o["institution_abbr"], "tag": charts.initials(o["name"]), "issue_rows": rs,
                         "prev_rows": m_prev.get(o["slug"], []), "mas": scores.mas(rs, w),
                         "prev_mas": scores.mas(m_prev.get(o["slug"], []), w), "vm": vm_estimate(m_now.get(o["slug"], rs), v)})
    by_inst = b.by(offs, lambda o: o["abbr"])
    kls = []
    for i in insts:
        # a K/L's articles: the ones naming it plus the ones naming its officials
        own = {a["id"]: a for a in i_now.get(i["abbr"], []) + [a for o in by_inst.get(i["abbr"], []) for a in m_now.get(o["key"], [])]}
        rs = {a["id"]: a for a in i_issue.get(i["abbr"], []) + [a for o in by_inst.get(i["abbr"], []) for a in o["issue_rows"]]}
        if rs:
            kls.append({"key": i["abbr"], "kind": "lembaga", "name": i["name"], "label": i["abbr"], "abbr": i["abbr"],
                        "tag": i["abbr"] if len(i["abbr"]) <= 4 else charts.initials(i["name"]), "issue_rows": list(rs.values()),
                        "prev_rows": i_prev.get(i["abbr"], []), "mas": scores.mas(list(rs.values()), w),
                        "vm": vm_estimate(list(own.values()) or list(rs.values()), v)})
    vm_desc = lambda e: (-(e["vm"] or 0), -len(e["issue_rows"]), e["label"])
    return sorted(offs, key=vm_desc)[:MAX_OFFICIALS], sorted(kls, key=vm_desc)


def speaks(a: dict, pattern: re.Pattern) -> int | None:
    """Where the entity (official or K/L name pattern) speaks in the article's title or snippet: it is followed in the
    same clause (no , ; .) by a colon, a quote mark or a speech verb ("Menkes Budi: ...", "BNPB minta ..."), or comes
    right after a speech verb ("..., kata Kepala BNPB"). The position (title first) or None when it does not speak."""
    for off, t in ((0, a["title"]), (1000, a["snippet"] or "")):
        for m in pattern.finditer(t):
            if (re.match(rf"[^,;.]{{0,60}}?(?::|[\"“”]|{SPEECH.pattern})", t[m.end():], re.IGNORECASE)
                    or re.search(rf"{SPEECH.pattern}\s+(?:\w+\s+){{0,2}}$", t[:m.start()], re.IGNORECASE)):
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


def statements(ctx: dict, officials: list[dict], insts: list[dict]) -> list[dict]:
    """Up to 12 statements, at most 2 per speaker, speakers by their riskiest statement. Speaker of an article = the
    official that speaks first in it (speaks()), else the K/L that does (one speaker per article)."""
    who = {e["key"]: e for e in ctx["officials"] + ctx["insts"]}
    pat = {o["slug"]: o["pattern"] for o in officials} | {i["abbr"]: i["pattern"] for i in insts}
    groups: dict[str, list[dict]] = {}
    for a in ctx["rows"]:
        for group in (ctx["officials"], ctx["insts"]):
            cands = [(p, e) for e in group if any(x["id"] == a["id"] for x in e["issue_rows"])
                     and (p := speaks(a, pat[e["key"]])) is not None]
            if cands:
                e = min(cands, key=lambda c: c[0])[1]
                arah = direction(a)
                vm = (who.get(e["abbr"]) or e)["vm"]  # VM K/L = the speaker's institution, else the official's own
                groups.setdefault(e["key"], []).append({"who": e, "a": a, "arah": arah, "vm": vm, "risk": (vm or 0) * RISK[arah]})
                break
    order = sorted(groups.values(), key=lambda g: (-max(s["risk"] for s in g), -len(g)))
    out = []
    for g in order:
        picked = {id(a) for a in b.top_articles([s["a"] for s in g], PER_SPEAKER)}
        out += [s for s in sorted(g, key=lambda s: -s["risk"]) if id(s["a"]) in picked]
    out = out[:MAX_STATEMENTS]
    for i, s in enumerate(out, 1):
        s["no"] = i
    return out


def figures(st: list[dict], rows: list[dict]) -> list[dict]:
    """Numbers with a unit that the statements give (first statement per unit wins), with the other values of the
    same unit in the issue's other headlines and snippets. Quoted from the text, never computed."""
    out, seen = [], set()
    for s in st:
        a = s["a"]
        for label, rx in FIGURES:
            if label in seen:
                continue
            for part in [a["title"]] + re.split(r"(?<=[.!?])\s+", a["snippet"] or ""):
                if m := rx.search(part):
                    break
            else:
                continue
            seen.add(label)
            value = m.group(0).strip()
            other = Counter()
            for o in rows:
                if o["id"] != a["id"]:
                    for x in rx.findall(b.text(o)):
                        if x.strip().lower() != value.lower():
                            other[(x.strip(), o["outlet"] or "berita")] += 1
            selisih = ("Angka lain di berita isu ini: " + "; ".join(f"{v} ({o})" for (v, o), _ in other.most_common(3)) + "."
                       if other else "Tidak ada angka lain dengan satuan ini di berita isu ini.")
            out.append({"angka": label, "terbaru": b.clip(part, 150),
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
    points.append({"lead": "Reaksi publik belum terukur.",
                   "text": f"{len(ctx['posts'])} unggahan media sosial terkait isu; komentar warga belum ditarik, jadi PRS belum dihitung."})
    seen, arahan = set(), []
    for s in risky:
        if s["who"]["key"] not in seen and len(arahan) < 4:
            seen.add(s["who"]["key"])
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
    ents = ctx["officials"] + ctx["insts"]
    said = {s["who"]["key"] for s in ctx["statements"]}
    baru = [e for e in ents if e["key"] in said and not e["prev_rows"]]
    delta = lambda e: len(e["issue_rows"]) - len(e["prev_rows"])
    menguat = sorted((e for e in ents if e["prev_rows"] and delta(e) > 0), key=lambda e: -delta(e))
    mereda = sorted((e for e in ents if delta(e) < 0), key=delta)
    item = lambda e: {"title": b.clip(e["label"], 50), "text": b.clip(f"{len(e['prev_rows'])} → {len(e['issue_rows'])} judul berita; MAS {_s(e['mas'])}.", 100)}
    none = [{"title": "Tidak ada", "text": f"Tidak ada perubahan dibanding {ctx['prev_label']}."}]
    cols = [{"label": "BARU", "tone": "teal",
             "items": [{"title": b.clip(e["label"], 50), "text": b.clip(next(s["a"]["title"] for s in ctx["statements"] if s["who"] is e), 100)}
                       for e in baru[:4]] or none},
            {"label": "MENGUAT", "tone": "red", "items": [item(e) for e in menguat[:3]] or none},
            {"label": "MEREDA", "tone": "gold", "items": [item(e) for e in mereda[:3]] or none}]
    short = ctx["issue"]["short"]
    return {"type": "pj_perubahan", "eyebrow": f"Perubahan dibanding edisi {ctx['prev_label']}",
            "title": b.clip(f"{len(baru)} penutur baru, {len(menguat)} menguat, {len(mereda)} mereda dibanding {ctx['prev_label']}", 90),
            "columns": cols,
            "scores": {"title": "SKOR · −100 kontra s.d. +100 pro",
                       "chips": [{"label": f"PRS isu {short}", "value": "—", "note": "belum terhubung · komentar warga"},
                                 {"label": f"MAS isu {short}", "value": _s(ctx["mas"]), "note": f"{ctx['prev_label']}: {_s(ctx['prev_mas'])}"}],
                       "cards": [{"who": f"{b.clip(o['label'], 28)} · MAS", "value": f"{_s(o['mas'])} (dari {_s(o['prev_mas'])})",
                                  "note": f"{len(o['issue_rows'])} judul berita; PRS belum terhubung"} for o in ctx["officials"][:3]]},
            "footnote": _foot(ctx, f"{_news(ctx)} dibanding 24 jam sebelumnya (edisi {ctx['prev_label']}); jumlah judul yang menyebut pejabat/K-L")}


def _vm(ctx: dict) -> dict:
    offs, kls = ctx["officials"], [k for k in ctx["insts"] if k["vm"] is not None][:12]
    prev_keys = {o["key"] for o in offs if o["prev_rows"]}
    rows = [{"pejabat": b.clip(o["label"], 38), "komentar": {"v": None, "ind": False}, "prs": {"v": scores.prs(), "ind": False},
             "mas": {"v": o["mas"], "ind": len(o["issue_rows"]) < 10}, "vm": {"v": o["vm"] or 0.0, "ind": True},
             "new": o["key"] not in prev_keys} for o in offs]
    hot = [k["label"] for k in kls[:3]]
    return {"type": "pj_vm", "eyebrow": "Viral Meter dan skor per pejabat",
            "title": b.clip(f"{', '.join(hot)} teratas di Viral Meter K/L; PRS menunggu data komentar" if hot
                            else "Belum ada K/L yang disebut di berita isu ini", 90),
            "bars": [{"label": k["label"], "vm": k["vm"]} for k in kls],
            "bars_caption": f"Viral Meter 0–100 (estimasi) · {ctx['window']}",
            "bars_note": "Viral Meter K/L estimasi: rumus Viral Meter edisi ini atas berita yang menyebut K/L atau pejabatnya "
                         "(pangsa berita dan jangkauan media; momentum netral). Merah > 72 = siapkan respons.",
            "table_title": f"SKOR PER PEJABAT · {len(rows)} PEJABAT", "columns": ["Pejabat", "Skor komentar", "PRS", "MAS", "VM"],
            "rows": rows,
            "table_note": "Bacaan: skor komentar dan PRS belum terhubung (komentar warga belum ditarik). MAS = arah judul berita "
                          "berbobot media; * = berita <10 (indikatif). VM = estimasi. Nama emas = baru dibanding edisi sebelumnya.",
            "footnote": _foot(ctx, f"{_news(ctx)}; Viral Meter isu dari skor edisi, Viral Meter pejabat dan K/L estimasi")}


def _kuadran(ctx: dict) -> dict:
    snap = ctx["snap"]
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


def _posisi(ctx: dict) -> dict:
    nos = b.by(ctx["statements"], lambda s: s["who"]["key"])
    rows = [{"pejabat": b.clip(f"{o['label']} ({o['tag']})", 40),
             "pernyataan": ", ".join(f"#{s['no']}" for s in nos.get(o["key"], [])) or "tanpa pernyataan",
             "prs": "—", "vm": _vm_s(o["vm"]), "kuadran": "—", "data": "judul berita saja",
             "catatan": b.clip(b.top_articles(o["issue_rows"], 1)[0]["title"], 80), "new_point": not o["prev_rows"]}
            for o in ctx["officials"]]
    return {"type": "pj_posisi", "eyebrow": "Posisi semua pejabat",
            "title": b.clip(f"{len(rows)} pejabat disebut; posisi kuadran menunggu PRS dari komentar warga", 90),
            "columns": ["Pejabat", "Pernyataan", "PRS", "Viral Meter", "Kuadran", "Data warga", "Catatan"], "rows": rows,
            "note": "Bacaan: ● = baru disebut dibanding edisi sebelumnya. \"judul berita saja\" = belum ada komentar warga; "
                    "PRS dan kuadran tampil setelah komentar ditarik. Catatan = judul berita teratas yang menyebut pejabat.",
            "footnote": _foot(ctx, f"{_news(ctx)}; nomor pernyataan merujuk edisi ini")}


def _daftar(ctx: dict) -> dict:
    st, k = ctx["statements"], _count_arah(ctx["statements"])
    rows = [{"no": s["no"], "penutur": b.clip(f"{s['who']['name']} · {s['who']['label']}" if s["who"]["kind"] == "pejabat"
                                              else f"{s['who']['label']} · pernyataan lembaga", 48),
             "inti": b.clip(s["a"]["title"], 100), "arah": s["arah"], "vm": _vm_s(s["vm"]), "page": s["slide"]} for s in st]
    return {"type": "pj_daftar", "eyebrow": f"Pernyataan {ctx['window']}",
            "title": b.clip(f"{len(st)} pernyataan kunci: {k[SEJALAN]} sejalan, {k[SELARAS]} perlu diselaraskan, {k[MENEKAN]} menekan", 90),
            "columns": ["#", "Penutur", "Inti", "Arah", "VM K/L", "Hlm"], "rows": rows,
            "footnote": _foot(ctx, f"{_news(ctx)}; \"Arah\" dari sikap judul berita terhadap pemerintah (label Jev); "
                                   "VM K/L = Viral Meter lembaga penutur (estimasi)")}


def _card(ctx: dict, s: dict) -> dict:
    who, a = s["who"], s["a"]
    c = b.counts(who["issue_rows"])
    role = f"{who['label']} · {_when(a)}" if who["kind"] == "pejabat" else f"Pernyataan lembaga · {_when(a)}"
    return {"no": s["no"], "label": who["label"], "tag": who["tag"], "name": b.clip(who["name"], 46), "role": b.clip(role, 60), "arah": s["arah"],
            "vm": _vm_s(s["vm"]), "text": b.clip(a["snippet"] or a["title"], 300), "headline": b.clip(a["title"], 140),
            "outlet": a["outlet"] or "berita", "domain": _domain(a),
            "positif": b.clip(f"{c['pos']} dari {c['n']} judul isu ini yang menyebut {b.clip(who['label'], 28)} bernada positif.", 90),
            "negatif": b.clip(f"{c['neg']} dari {c['n']} judul bernada negatif. Reaksi komentar warga belum terhubung.", 130),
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
                      {"term": "PRS (Public Reaction Score)", "text": "Bagaimana warga bereaksi terhadap pejabat, dari komentar (belum terhubung)."},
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
    rows = sorted(({"pejabat": b.clip(o["label"], 34), "initials": o["tag"], "mas": float(o["mas"]), "prs": scores.prs(),
                    "bobot": "0%", "pts": float(o["mas"]), "pts_ind": True,
                    "prev": None if o["prev_mas"] is None else float(o["prev_mas"]), "prev_ind": True,
                    "new": not o["prev_rows"]} for o in ctx["officials"] if o["mas"] is not None), key=lambda r: -r["pts"])
    title = (f"{rows[0]['pejabat']} tertinggi, {rows[-1]['pejabat']} terendah dari judul berita" if len(rows) > 1
             else "PTS per pejabat dari judul berita")
    return {"type": "pj_pts", "eyebrow": "PTS (Perception Total Score) · gabungan media dan publik", "title": b.clip(title, 90),
            "columns": ["Pejabat", "MAS", "PRS", "Bobot PRS", "PTS", ctx["prev_label"]], "rows": rows,
            "axis_label": "PTS (Perception Total Score): −100 s.d. +100",
            "note": "Cara membaca: PTS = separuh MAS pejabat dan separuh PRS. PRS belum terhubung (komentar warga belum ditarik), "
                    "jadi bobot PRS 0% dan PTS = MAS (*). Kolom tanggal = MAS edisi sebelumnya. Nama emas = baru di edisi ini.",
            "footnote": _foot(ctx, f"judul {_news(ctx)} yang menyebut pejabat; MAS = arah judul berbobot media")}


def _arahan(ctx: dict) -> dict:
    rows, seen = [], set()
    for s in sorted(ctx["statements"], key=lambda s: -s["risk"]):
        if s["who"]["key"] in seen:
            continue
        seen.add(s["who"]["key"])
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
            "items": [{"no": s["no"], "outlet": s["a"]["outlet"] or "berita", "text": b.clip(s["a"]["title"], 100),
                       "url": s["a"]["url"] or ""} for s in st],
            "data": f"Data: {_news(ctx)}: {len(ctx['rows'])} judul isu {ctx['issue']['short']} dari {outlets} media; "
                    f"{len(ctx['posts'])} unggahan media sosial pada jendela yang sama. Arah pernyataan dari label sikap judul "
                    "(Jev). Viral Meter pejabat, K/L, dan kanal = estimasi dengan rumus Viral Meter edisi ini (momentum netral), "
                    "bertanda *. PRS dan komentar warga belum terhubung. Semua waktu WIB."}

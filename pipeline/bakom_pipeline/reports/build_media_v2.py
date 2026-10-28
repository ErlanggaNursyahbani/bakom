"""Media Summary v2 (kind 'media_v2', 31 pp A4 portrait) from the DB, in the shape of
tests/fixtures/reports/media_v2_26okt.json (the contract: same keys, page types and order).

Data = the CLOSED edition D: articles published D-1 07:00 -> D 07:00 WIB (build_common.edition_end), government news
as in build_media (a tracked issue or Jev about_government >= 0.5), grouped into the clusters of clusters.MEDIA; the
8-day timeline and every multi-week series end at that close. Scores: MAS (scores.mas, outlet weights of the 30 days
before the close); PRS = scores.prs() = None until comment data exists, so PRS cells show "—" and PTS (½ MAS + ½ PRS)
is None. Social posts carry no stance label and no per-post Viral Meter: those cells are pending, never estimated.

Peta Tokoh 3 bulan (pages 14-21): 13 weeks and three 30-day months back from the close, per jabatan (officials.position
without its parenthetical, so successive holders share a row). Mentions match build_common.officials (full names are
blanked first, as build_common.mentions does), translated to Postgres regexes and aggregated in SQL: per jabatan x
week x month x cluster the article count and the MAS sums (scores.mas: sum(weight x stance) / sum(weight)), plus the
most kontra / pro headline per week, month and quarter. Weeks and months before the pipeline's first article are None.

Narrative text is deterministic (template sentences from the numbers); writer.py rewrites it in the worker.
"""
import math
import re
from collections import Counter
from datetime import date, datetime, time, timedelta

import psycopg

from ..config import WIB
from . import build_common as b
from . import build_media as bm
from . import charts, scores
from . import clusters as cl

CFG = {"title": "Media Summary", "class": "DOKUMEN INTERNAL", "accent": "gold", "focus_h": 24, "days": 8,
       "word": "Isu", "cluster_word": "isu", "per_page": 7, "per_cluster": 3}
READ = ("Cara membaca: MAS (Media Agenda Score) = intensi redaksi pada judul berita, berbobot porsi berita tiap media "
        "30 hari terakhir; −100 kontra s.d. +100 pro pemerintah. PRS (Public Reaction Score) = reaksi publik dari "
        f"komentar warga: {b.PENDING.lower()}.")
LEGEND = {"pos": "Judul pro", "neu": "Netral", "neg": "Judul kontra"}
WEEKS, MONTHS, MONTH_D = 13, 3, 30
TOKOH_3B = 16  # jabatan on the 3-month pages, most mentioned first
IND_WEEK, IND_MONTH, IND_CELL = 3, 10, 5  # fewer stance-labelled headlines than this = indikatif (* / hollow dot)
MIN_CLAIM = 3  # a tokoh needs this many articles before the summary calls it the most pro / kontra
KANAL_N = 30  # outlets on the media map (busiest first)
CY12, CY14 = 417.0, 437.8  # network centres (pt from the page top) of the 24-hour and 3-month tokoh maps
NOT_GOV = {None, "DPR", "Malaysia", "Singapura"}
JENIS = [("publik", "Media publik", "ANTARA, RRI, TVRI, InfoPublik"),
         ("swasta", "Media nasional swasta", "portal berita nasional dan daerah"),
         ("internasional", "Media berbahasa Inggris", "media internasional dan edisi Inggris")]


def build(con: psycopg.Connection, day: str | date, params: dict | None = None) -> dict:
    """worker.BUILDERS entry; Media Summary takes no input, so params is unused. data['_sumber'] grounds writer.py,
    which pops it."""
    ctx = context(con, day)
    day = ctx["day"]
    pages = [_ringkasan(ctx), _peta_sentimen(ctx), _analisis_klaster(ctx), *_berita_kunci(ctx), _linimasa(ctx),
             _per_klaster(ctx), _peta_tokoh(ctx), _tokoh_rincian(ctx)]
    pages += _tokoh_3bulan(ctx)
    pages += [_peta_kanal(ctx), _kanal_rincian(ctx), _medsos_skor(ctx), _medsos_lanjutan(ctx), _tambahan(ctx),
              *_rekomendasi(ctx)]
    pages += [*bm._sumber_tautan(ctx, pages), _sumber_kredit(ctx, pages)]
    t3 = ctx["t3"]
    cover = {**bm.ORG, "eyebrow": None, "title": "Media Summary", "date_label": b.date_label(day), "lede": _cover_lede(ctx),
             "period_note": f"Cakupan: media daring (portal berita) dan media sosial. Fokus 24 jam (edisi tertutup "
                            f"{ctx['window']}); tren {b.span(ctx['days'][0], day)} {day.year}; Peta Tokoh 3 bulan "
                            f"{t3['span']}. Waktu dalam WIB."}
    return {"kind": "media_v2", "date": day.isoformat(), "date_label": b.date_label(day),
            "data_as_of": b.as_of_label(b.as_of(con, day)), "classification": CFG["class"], "title": CFG["title"],
            "accent": CFG["accent"], "cover": cover, "pages": pages,
            "_sumber": b.sources([(c["label"], c["rows"], []) for c in ctx["clusters"]]
                                 + [("Media sosial", [], ctx["posts"])], n_posts=8)}


def context(con: psycopg.Connection, day: str | date) -> dict:
    """Corpus, clusters, windows and scores of edition `day`: what every page reads."""
    day = b.as_day(day)
    end = b.edition_end(day)
    start = end - timedelta(hours=CFG["focus_h"])
    days = b.day_range(day, CFG["days"])
    every = [a for a in b.articles(con, datetime.combine(days[0], time(0), WIB), end) if bm._in_corpus(a, "media")]
    for a in every:
        a["cluster"] = cl.media_cluster(a["issue_key"], b.text(a))
    rows = [a for a in every if a["published_at"] > start]
    posts = b.social(con, end - timedelta(days=7), end)
    meta = b.issues(con)
    w = scores.outlet_weights(con, end)
    ctx = {"kind": "media", "cfg": CFG, "day": day, "end": end, "start": start, "days": days, "rows": rows,
           "every": every, "posts": [p for p in posts if p["published_at"] > start], "posts_7d": posts, "meta": meta,
           "clusters": bm._clusters(rows, "media", meta), "officials": b.officials(con),
           "institutions": b.institutions(con), "weights": w, "snapshots": b.snapshots(con, day),
           "period": f"{b.span(start.astimezone(WIB).date(), day)} {day.year}",
           "window": f"{b.short(start.astimezone(WIB).date())} 07.00 – {b.short(day)} 07.00 WIB"}
    for c in ctx["clusters"]:
        c["mas"] = scores.mas(c["rows"], w)
    ctx["tokoh"] = bm._tokoh(ctx)
    for t in ctx["tokoh"]:
        t["mas"] = scores.mas(t["rows"], w)
    ctx["tokoh"] = [t for t in ctx["tokoh"] if t["mas"] is not None]
    ctx["t3"] = tokoh_3bulan(con, end, ctx["officials"], w)
    return ctx


# ---------------------------------------------------------------------------- helpers

def _mas(ctx: dict, rows: list[dict]) -> int | None:
    return scores.mas(rows, ctx["weights"])


def _s(v) -> str:
    """MAS/PRS text: +8 / −12 / — (None)."""
    return "—" if v is None else b.signed(v)


def _scored(ctx: dict, named: bool = True) -> list[dict]:
    """Clusters with a MAS (the score columns need a number), porsi desc; named=True leaves out Isu lain."""
    return [c for c in (bm._named(ctx) if named else ctx["clusters"]) if c["mas"] is not None]


def _mood(v) -> str:
    return "cenderung pro" if (v or 0) > 20 else "cenderung kontra" if (v or 0) < -10 else "cenderung berimbang"


def _outlets(ctx: dict) -> list[dict]:
    out = bm._outlets(ctx)
    for o in out:
        o["mas"] = _mas(ctx, o["rows"])
    return [o for o in out if o["mas"] is not None]


def _src(ctx: dict, extra: str = "") -> str:
    return f"Sumber: berita daring tentang program atau isu pemerintah, {ctx['window']} (edisi tertutup){extra}. " + READ


# ---------------------------------------------------------------------------- 24-hour pages

def _cover_lede(ctx: dict) -> str:
    s, m = bm._stat(ctx["rows"]), _mas(ctx, ctx["rows"])
    sc = sorted(_scored(ctx), key=lambda c: c["mas"])
    out = (f"Redaksi {_mood(m)}, MAS (Media Agenda Score) {_s(m)}; reaksi publik, PRS (Public Reaction Score): "
           f"{b.PENDING.lower()}. {b.fmt(len(ctx['rows']), 0)} judul berita dalam 24 jam sampai {b.short(ctx['day'])} 07.00 WIB, "
           f"{b.fmt(s['shares']['pos'])}% pro dan {b.fmt(s['shares']['neg'])}% kontra.")
    if sc:
        out += f" Paling pro: {sc[-1]['label']} ({_s(sc[-1]['mas'])}); paling kontra: {sc[0]['label']} ({_s(sc[0]['mas'])})."
    return out


def _ringkasan(ctx: dict) -> dict:
    s, m = bm._stat(ctx["rows"]), _mas(ctx, ctx["rows"])
    sh, sc = s["shares"], sorted(_scored(ctx), key=lambda c: c["mas"])
    lede = (f"Dalam 24 jam edisi ini ({ctx['window']}), {b.fmt(len(ctx['rows']), 0)} judul berita daring tentang "
            f"pemerintah dinilai: {b.fmt(sh['pos'])}% pro pemerintah, {b.fmt(sh['neu'])}% netral, dan {b.fmt(sh['neg'])}% "
            f"kontra. Media Agenda Score (MAS) {_s(m)}.")
    if sc:
        lede += (f" Judul paling pro ada di {sc[-1]['label']} (MAS {_s(sc[-1]['mas'])}); paling kontra di {sc[0]['label']} "
                 f"(MAS {_s(sc[0]['mas'])}).")
    lede += f" Public Reaction Score (PRS) dari komentar warga: {b.PENDING.lower()}."
    temuan = [{"label": "Reaksi publik", "text": f"PRS (Public Reaction Score): {b.PENDING}; komentar warga belum "
                                                 "dihimpun, sehingga reaksi publik per isu belum terukur."}]
    named = bm._named(ctx)
    if named:
        temuan.append({"label": "Isu", "text": ", ".join(f"{c['label']} ({b.fmt(c['porsi'])}%)" for c in named[:5])
                       + " paling banyak diberitakan."})
    days = [(d, _mas(ctx, rs)) for d, rs in _per_day(ctx)]
    pts = [(d, v) for d, v in days if v is not None]
    if pts:
        lo, hi = min(pts, key=lambda x: x[1]), max(pts, key=lambda x: x[1])
        temuan.append({"label": "Linimasa", "text": f"MAS harian terendah {_s(lo[1])} pada {b.short(lo[0])} dan tertinggi "
                                                     f"{_s(hi[1])} pada {b.short(hi[0])} ({b.span(ctx['days'][0], ctx['day'])})."})
    if ctx["tokoh"]:
        t = ctx["tokoh"][0]
        ts = sorted([t for t in ctx["tokoh"][:12] if len(t["rows"]) >= MIN_CLAIM] or ctx["tokoh"][:1], key=lambda t: t["mas"])
        temuan.append({"label": "Tokoh", "text": f"{t['name']} paling sering disebut ({b.fmt(len(t['rows']), 0)} berita, "
                                                  f"MAS {_s(t['mas'])}). Judul paling kontra melekat pada {ts[0]['name']} "
                                                  f"({_s(ts[0]['mas'])}); paling pro pada {ts[-1]['name']} ({_s(ts[-1]['mas'])})."})
    jenis = {k: _mas(ctx, [a for a in ctx["rows"] if b.media_type(a) == k]) for k, *_ in JENIS}
    temuan.append({"label": "Media", "text": f"MAS media publik (ANTARA, RRI, TVRI, InfoPublik) {_s(jenis['publik'])}, "
                                              f"media nasional swasta {_s(jenis['swasta'])}."})
    items = []
    for c in sc[:5]:
        items.append({"lead": "≤ 24 jam" if c["mas"] < -10 else "≤ 72 jam",
                      "text": f"{c['label']}: {b.fmt(c['shares']['neg'])}% judul kontra dari {b.fmt(len(c['rows']), 0)} "
                              f"berita (MAS {_s(c['mas'])}); siapkan data resmi dan juru bicara.",
                      "tail": " · ".join(c["kl"]), "_ctx": b.grounding(c["rows"], 4)})
    return {"type": "ringkasan_eksekutif",
            "header": bm._header("RINGKASAN EKSEKUTIF", f"Judul berita {_mood(m)}: MAS (Media Agenda Score) {_s(m)}; "
                                 "PRS (Public Reaction Score) belum terhubung", "lightbulb"),
            "intro": None, "lede": lede, "temuan_kunci": temuan[:5],
            "arahan": {"title": "ARAHAN / REKOMENDASI BAKOM · 24–72 JAM", "note": "rincian per isu di halaman Rekomendasi",
                       "items": items},
            "footnote": _src(ctx)}


def _peta_sentimen(ctx: dict) -> dict:
    s, m = bm._stat(ctx["rows"]), _mas(ctx, ctx["rows"])
    sh, sc = s["shares"], sorted(_scored(ctx), key=lambda c: c["mas"])
    pro = [c["label"] for c in sorted(sc, key=lambda c: -c["counts"]["pos"])[:3]]
    kontra = [c["label"] for c in sorted(sc, key=lambda c: -c["counts"]["neg"])[:3]]
    overall = {"title": "SECARA KESELURUHAN", "pos": sh["pos"], "neu": sh["neu"], "neg": sh["neg"], "score": m or 0,
               "center": _s(m), "score_caption": "Media Agenda Score", "legend": {"pos": "Judul pro pemerintah",
                                                                                   "neu": "Netral", "neg": "Judul kontra pemerintah"},
               "bullets": [(f"Angka tengah lingkaran = Media Agenda Score (MAS) {_s(m)}: arah judul berita menurut redaksi, "
                            f"berbobot porsi berita tiap media; {b.fmt(s['counts']['labelled'], 0)} dari "
                            f"{b.fmt(len(ctx['rows']), 0)} judul berlabel."),
                           f"{b.fmt(sh['pos'])}% judul pro pemerintah, terbanyak di " + ", ".join(pro) + ".",
                           f"{b.fmt(sh['neg'])}% judul kontra, terbanyak di " + ", ".join(kontra) + "."]}
    rows = [{"label": c["label"], "neg": round(c["shares"]["neg"]), "neu": round(c["shares"]["neu"]),
             "pos": round(c["shares"]["pos"]), "prs": scores.prs(), "prs_indicative": False, "mas": c["mas"],
             "porsi": c["porsi"]} for c in sc]
    title = (f"{sc[-1]['label']} paling pro (MAS {_s(sc[-1]['mas'])}), {sc[0]['label']} paling kontra "
             f"(MAS {_s(sc[0]['mas'])}); PRS belum terhubung") if sc else "Peta skor isu"
    return {"type": "peta_sentimen", "header": bm._header("PETA SKOR ISU", title, "pie"), "intro": None,
            "overall": overall,
            "chart": {"title": "PRS (PUBLIC REACTION SCORE) DAN MAS (MEDIA AGENDA SCORE) PER ISU · urut dari MAS paling kontra",
                      "headers": ["PRS\n(reaksi\npublik)", "MAS\n(judul\nberita)", "Porsi\nberita"],
                      "legend": ["Judul kontra", "Netral", "Judul pro"], "rows": rows},
            "bullets": [],
            "reading_note": "Cara membaca: batang = porsi judul berita kontra (merah), netral (abu-abu), dan pro (hijau). "
                            "Kolom PRS = reaksi publik isu tersebut (— = sumber belum terhubung); kolom MAS = intensi "
                            "redaksi judul isu ini (24 jam).",
            "footnote": _src(ctx, "; \"Isu lain\" tidak ditampilkan")}


def _narasi(rs: list[dict], sentiment: str) -> str:
    return b.clip(bm._headline(rs, sentiment), 95)


def _analisis_klaster(ctx: dict) -> dict:
    sc = _scored(ctx, named=False)
    top = sc[:2]
    title = (f"{len(sc)} isu: {' dan '.join(c['label'] for c in top)} paling banyak diberitakan" if top else "Analisis per isu")
    return {"type": "analisis_klaster", "header": bm._header("ANALISIS PER ISU", title, "list"),
            "intro": f"Isu disusun dari isu terpantau dan kata kunci judul berita (klaster Media Summary). Urutan menurut "
                     f"porsi pemberitaan 24 jam ({ctx['window']}).",
            "columns": ["Isu", "Porsi", "PRS (reaksi publik)", "MAS (judul berita)", "Narasi pro utama", "Narasi kritis utama"],
            "clusters": [{"label": c["label"], "porsi": c["porsi"], "prs": scores.prs(), "prs_indicative": False,
                          "mas": c["mas"], "narasi_positif": _narasi(c["rows"], "positif"),
                          "narasi_kritis": _narasi(c["rows"], "negatif"), "_ctx": b.grounding(c["rows"], 8)} for c in sc],
            "footnote": _src(ctx, "; narasi = judul teratas tiap isu, tautan di halaman Sumber")}


def _berita_kunci(ctx: dict) -> list[dict]:
    pages = bm._berita_kunci(ctx)[:5]
    rows = {c["label"]: c["rows"] for c in ctx["clusters"]}
    for p in pages:
        for a in (a for s in p["sections"] for a in s["articles"]):  # writer.py writes the bullets from these
            a["_ctx"] = b.grounding(rows.get(a["category"], []), 6, near=a["title"])
        p["sentiment_label"] = "Narasi"
        p["footnote"] = "Ringkasan disusun dari judul dan cuplikan berita; Narasi = label judul (pro, netral, kontra); tautan lengkap di halaman Sumber."
    return pages


def _per_day(ctx: dict) -> list[tuple[date, list[dict]]]:
    g = b.by(ctx["every"], lambda a: a["published_at"].astimezone(WIB).date())
    return [(d, g.get(d, [])) for d in ctx["days"]]


def _linimasa(ctx: dict) -> dict:
    per = _per_day(ctx)
    counts = [b.counts(rs) for _, rs in per]
    y_max, y_step = bm._nice(max((c["n"] for c in counts), default=1), 6)
    triggers = []
    for d, rs in per:
        if rs:
            named = [a for a in rs if a["cluster"]["key"] != cl.ISU_LAIN["key"]] or rs
            big = Counter(a["cluster"]["key"] for a in named).most_common(1)[0][0]
            a = b.top_articles([x for x in rs if x["cluster"]["key"] == big], 1)[0]
            biggest = [k for k, _ in Counter(x["cluster"]["key"] for x in named).most_common(4)]
            triggers.append({"date": b.short(d), "text": b.clip(a["title"], 150),
                             "tag": a["cluster"].get("short") or re.split(r" [&(,]", a["cluster"]["name"])[0],
                             "_ctx": b.grounding([x for k in biggest for x in b.top_articles(
                                 [y for y in named if y["cluster"]["key"] == k], 2)], 8)})
    mas = [(d, _mas(ctx, rs)) for d, rs in per]
    pts = [x for x in mas if x[1] is not None]
    lo = min(pts, key=lambda x: x[1]) if pts else None
    return {"type": "linimasa_7hari",
            "header": bm._header("LINIMASA 7 HARI", f"MAS (Media Agenda Score) harian terendah pada {b.short(lo[0])} ({_s(lo[1])})"
                                 if lo else "Linimasa 7 hari", "clock"),
            "intro": f"Jumlah judul berita per hari menurut intensi redaksi (batang) dan MAS harian (garis), "
                     f"{b.span(ctx['days'][0], ctx['day'])} {ctx['day'].year}. {b.short(ctx['day'])} hanya sampai 07.00 WIB.",
            "chart": {"line_label": "Media Agenda Score (MAS) harian", "y_max": y_max, "y_step": y_step, "legend": LEGEND,
                      "days": [{"label": bm._day_label(ctx, d), "pos": c["pos"], "neu": c["neu"], "neg": c["neg"],
                                "score": v} for (d, v), c in zip(mas, counts)]},
            "triggers_title": "PERISTIWA PEMICU", "triggers": triggers[-8:],
            "note": f"Catatan: hari terakhir ({b.short(ctx['day'])}) hanya sampai 07.00 WIB (edisi tertutup); pemicu = judul "
                    "teratas dari isu terbesar hari itu. Hari tanpa berita berlabel tidak punya titik MAS.",
            "footnote": f"Sumber: berita daring {b.span(ctx['days'][0], ctx['day'])} {ctx['day'].year}, hari dalam WIB. "
                        "MAS harian = intensi redaksi judul berita hari itu, berbobot porsi berita tiap media. " + READ}


def _per_klaster(ctx: dict) -> dict:
    days = ctx["days"]
    g = b.by(ctx["every"], lambda a: a["cluster"]["key"])
    panels = []
    for c in bm._named(ctx)[:12]:
        rs = g.get(c["key"], [])
        series = b.daily(rs, days)
        peak = max(range(len(days)), key=lambda k: series[k]["n"])
        top = b.top_articles([a for a in rs if a["published_at"].astimezone(WIB).date() == days[peak]], 1)
        panels.append({"label": c["label"], "score_7d": _mas(ctx, rs), "y_max": bm._nice(max(s["n"] for s in series), 4)[0],
                       "series": [{"pos": s["pos"], "neu": s["neu"], "neg": s["neg"]} for s in series],
                       "annotations": [{"index": peak, "text": b.clip(top[0]["title"], 34), "_ctx": b.grounding(
                           [a for a in rs if a["published_at"].astimezone(WIB).date() == days[peak]], 3)}] if top else []})
    big = max(panels, key=lambda p: max(s["pos"] + s["neu"] + s["neg"] for s in p["series"]), default=None)
    return {"type": "linimasa_per_klaster",
            "header": bm._header("LINIMASA PER ISU", f"Pemicu tiap isu per hari; volume harian tertinggi di {big['label']}"
                                 if big else "Pemicu tiap isu per hari", "clock"),
            "intro": "Jumlah judul berita harian per isu: hijau = judul pro, abu-abu = netral, merah = judul kontra. "
                     "Label emas menandai judul di hari puncak.",
            "columns": 4, "x_labels": [str(d.day) for d in days[:-1]] + [f"{days[-1].day}p"], "score_label": "MAS 7 hari",
            "panels": panels,
            "footnote": f"Sumber: berita daring {b.span(days[0], ctx['day'])} {ctx['day'].year} (\"{days[-1].day}p\" = "
                        f"{b.short(days[-1])} sampai 07.00 WIB). Skala sumbu tiap panel berbeda; \"MAS 7 hari\" = MAS isu "
                        "selama periode itu. " + READ}


def _peta_tokoh(ctx: dict) -> dict:
    named = _scored(ctx)[:12]
    keys = {c["key"] for c in named}
    tokoh = ctx["tokoh"][:13]
    hub = tokoh[0] if tokoh else None
    nodes, edges = [], []
    for k, c in enumerate(named):
        x, y = bm._ring(len(named), k, 120, 118, cy=CY12, phase=-math.pi / 2 + math.pi / max(len(named), 1))
        nodes.append({"id": f"k-{c['key']}", "kind": "klaster", "name": c["label"], "label": c["label"], "sublabel": None,
                      "count": None, "value": len(c["rows"]), "score": c["mas"], "initials": None, "x": x, "y": y, "hub": False})
    outer = tokoh[1:]
    for k, t in enumerate(tokoh):
        x, y = (0.5, round(CY12 / 841.9, 3)) if t is hub else bm._ring(len(outer), k - 1, 205, 200, cy=CY12)
        nodes.append({"id": t["slug"], "kind": "tokoh", "name": t["name"], "label": t["name"], "sublabel": None,
                      "count": len(t["rows"]), "value": None, "score": t["mas"], "initials": None, "x": x, "y": y,
                      "hub": t is hub})
        per = b.by(t["rows"], lambda a: a["cluster"]["key"])
        top = sorted(((key, rs) for key, rs in per.items() if key in keys), key=lambda x: -len(x[1]))[:12 if t is hub else 3]
        for key, rs in top:
            edges.append({"source": t["slug"], "target": f"k-{key}", "weight": min(5, 1 + len(rs) // 3),
                          "tone": charts.tone(_mas(ctx, rs))})
    return {"type": "peta_tokoh",
            "header": bm._header("PETA TOKOH", f"{hub['name']} paling sering disebut ({len(hub['rows'])} berita, MAS "
                                 f"{_s(hub['mas'])})" if hub else "Peta tokoh", "users"),
            "intro": f"Garis menghubungkan tokoh dengan isu tempat ia disebut ({len(named)} isu terbesar); garis makin tebal "
                     "bila makin sering. Warna bingkai tokoh dan lingkaran isu mengikuti MAS: hijau = judul cenderung pro "
                     "(di atas +20), abu-abu = berimbang, merah = cenderung kontra (di bawah −10).",
            "network": {"cluster_value": "count", "nodes": nodes, "edges": edges},
            "footnote": "Sumber: berita daring 24 jam (edisi tertutup). MAS tokoh = intensi redaksi judul berita yang menyebut "
                        "nama tokoh, bukan sikap tokoh itu sendiri. Foto: Wikimedia Commons (kredit di halaman Sumber); "
                        "inisial = foto tidak tersedia."}


def _tokoh_rincian(ctx: dict) -> dict:
    cards = [{"name": t["name"], "role": t["role"], "score": t["mas"], "count": len(t["rows"]),
              "note": b.clip(b.top_articles(t["rows"], 1)[0]["title"], 120), "kind": "tokoh", "initials": None,
              "_ctx": b.grounding(t["rows"], 6)}
             for t in ctx["tokoh"][:18]]
    pro = [t["name"] for t in ctx["tokoh"][:18] if t["mas"] > 20][:2]
    kontra = [t["name"] for t in ctx["tokoh"][:18] if t["mas"] < -10][:2]
    title = "; ".join(x for x in [f"judul tentang {' dan '.join(pro)} cenderung pro" if pro else "",
                                  f"judul tentang {' dan '.join(kontra)} cenderung kontra" if kontra else ""] if x)
    return {"type": "tokoh_rincian",
            "header": bm._header("PETA TOKOH (RINCIAN)", (title[:1].upper() + title[1:]) if title
                                 else "MAS judul berita yang menyebut tiap tokoh", "users"),
            "intro": None, "score_label": "MAS", "cards": cards,
            "footnote": "Angka MAS = Media Agenda Score judul berita yang menyebut tokoh (24 jam); catatan = judul teratas. "
                        "Jabatan sesuai daftar pejabat. Inisial = foto tidak tersedia. " + READ}


def _peta_kanal(ctx: dict) -> dict:
    pts = [o for o in _outlets(ctx) if all(b.media_type(a) != "pemerintah" for a in o["rows"])][:KANAL_N]
    xs = [o["n"] for o in pts] or [1]
    x_min, x_max = max(1, min(xs) * 0.8), max(xs) * 1.25
    ticks = [t for t in (1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000) if x_min <= t <= x_max]
    med = sorted(xs)[len(xs) // 2]
    ys = [o["mas"] for o in pts] or [0]
    y_min, y_max = min(-20, math.floor((min(ys) - 5) / 20) * 20), max(20, math.ceil((max(ys) + 5) / 20) * 20)
    step = 20 if y_max - y_min <= 160 else 40
    big = [o for o in pts if o["n"] >= med]
    pos = sorted(big, key=lambda o: -o["mas"])[:5]
    neg = [o for o in sorted(big, key=lambda o: o["mas"])[:5] if o not in pos]
    return {"type": "peta_kanal_media",
            "header": bm._header("PETA KANAL MEDIA", (f"{', '.join(o['name'] for o in pos[:3])} memuat judul paling pro; "
                                 f"{', '.join(o['name'] for o in neg[:3])} paling kritis") if pos and neg else "Peta kanal media",
                                 "globe-chat"),
            "intro": "Posisi logo: ke kanan = makin banyak memberitakan isu pemerintah; ke atas = Media Agenda Score makin pro "
                     "(intensi redaksi judul berita). Garis putus-putus = median volume.",
            "scatter": {"x_label": "Jumlah berita 24 jam (skala log)",
                        "y_label": "MAS (Media Agenda Score): intensi redaksi judul, −100 kontra s.d. +100 pro",
                        "x_scale": "log", "x_min": round(x_min, 1), "x_max": round(x_max, 1), "x_ticks": ticks or [round(x_min)],
                        "y_min": y_min, "y_max": y_max, "fixed_y": True, "y_ticks": list(range(y_min, y_max + 1, step)),
                        "median_x": med,
                        "quadrants": {"tl": "Volume kecil · judul cenderung pro", "tr": "Volume besar · judul cenderung pro",
                                      "bl": "Volume kecil · judul cenderung kontra", "br": "Volume besar · judul cenderung kontra"},
                        "points": [{"name": o["name"], "berita": o["n"], "score": o["mas"]} for o in pts]},
            "callouts": [{"tone": "pos", "title": "Penguat judul pro",
                          "text": ", ".join(f"{o['name']} ({_s(o['mas'])})" for o in pos) + " paling pro di antara media "
                                  f"bervolume median ({med} berita) ke atas." if pos else "-"},
                         {"tone": "neg", "title": "Perlu pendekatan khusus",
                          "text": ", ".join(f"{o['name']} ({_s(o['mas'])})" for o in neg) + " paling kritis di antara "
                                  "media bervolume median ke atas." if neg else "-"}],
            "footnote": f"Sumber: berita daring 24 jam (edisi tertutup); {len(pts)} media dengan berita terbanyak. Situs "
                        "pemerintah (.go.id) tidak dimasukkan. Logo: "
                        "favicon situs resmi media dan Wikimedia Commons (kredit di halaman Sumber). " + READ}


def _kanal_rincian(ctx: dict) -> dict:
    outs = _outlets(ctx)
    top = outs[:18]
    x_max, x_step = bm._nice(max((o["n"] for o in top), default=1), 4)
    jenis = []
    for key, label, sub in JENIS:
        rs = [a for a in ctx["rows"] if b.media_type(a) == key]
        if rs and _mas(ctx, rs) is not None:
            jenis.append({"label": label, "sublabel": sub, **bm._stat(rs)["shares"], "score": _mas(ctx, rs)})
    gov = [a for a in ctx["rows"] if b.media_type(a) == "pemerintah"]
    neg = sorted([o for o in top if o["counts"]["neg"]], key=lambda o: -o["counts"]["neg"])[:3]
    table = []
    for o in outs[:8]:
        per = b.by(o["rows"], lambda a: a["cluster"]["name"])
        most = sorted(per.items(), key=lambda x: -len(x[1]))[:2]
        worst = max(per.items(), key=lambda x: sum(a["sentiment"] == "negatif" for a in x[1]))
        nneg = sum(a["sentiment"] == "negatif" for a in worst[1])
        table.append({"media": o["name"], "score": o["mas"],
                      "klaster_terbanyak": ", ".join(f"{k} ({round(100 * len(v) / o['n'])}%)" for k, v in most),
                      "paling_negatif": f"{worst[0]} ({nneg} judul kontra)" if nneg else "Tidak ada judul kontra"})
    pub = next((j for j in jenis if j["label"] == "Media publik"), None)
    swa = next((j for j in jenis if j["label"] == "Media nasional swasta"), None)
    title = (f"Judul media publik (MAS {_s(pub['score'])}) dibanding media nasional swasta (MAS {_s(swa['score'])})"
             if pub and swa else "MAS per media dan jenis media")
    return {"type": "kanal_media_rincian", "intro": None,
            "header": bm._header("PETA KANAL MEDIA (RINCIAN)", title, "globe-chat"),
            "bars": {"title": f"{len(top)} MEDIA DENGAN BERITA TERBANYAK", "x_max": x_max, "x_step": x_step, "legend": LEGEND,
                     "rows": [{"name": o["name"], **{k: o["counts"][k] for k in ("neg", "neu", "pos")}, "score": o["mas"]}
                              for o in top]},
            "jenis": {"title": "MAS (MEDIA AGENDA SCORE) MENURUT JENIS MEDIA", "rows": jenis,
                      "note": f"Situs pemerintah (.go.id) memuat {len(gov)} berita dalam 24 jam ini (MAS {_s(_mas(ctx, gov))}). "
                              "Kanal ini tidak dimasukkan ke peta media agar perbandingan tetap adil."},
            "perhatian": {"title": "YANG PERLU DIPERHATIKAN",
                          "bullets": [f"{o['name']}: {o['counts']['neg']} judul kontra dari {o['n']} berita (MAS {_s(o['mas'])})."
                                      for o in neg] or ["Tidak ada media dengan judul kontra."]},
            "table": {"title": "ISU YANG PALING SERING DIANGKAT MEDIA UTAMA",
                      "columns": ["Media", "MAS", "Isu terbanyak (porsi berita media tsb.)", "Isu dengan judul kontra terbanyak"],
                      "rows": table},
            "footnote": "Sumber: berita daring 24 jam (edisi tertutup). Angka di ujung batang = MAS media tersebut. " + READ}


def _post_when(p: dict) -> str:
    t = p["published_at"].astimezone(WIB)
    return f"{b.short(t.date())} {t:%H.%M}"


def _tag(ctx: dict, p: dict) -> str:
    return ctx["meta"].get(p["issue_key"], {}).get("short") or p["platform"].capitalize()


def _interaksi(p: dict) -> int:
    return p["likes"] + p["comments"] + p["shares"]


def _medsos_skor(ctx: dict) -> dict:
    posts = sorted(ctx["posts"], key=lambda p: -_interaksi(p))
    sc = sorted(_scored(ctx), key=lambda c: -c["mas"])
    snap = ctx["snapshots"][0] if ctx["snapshots"] else None
    issue = ctx["meta"].get(snap["key"], {}).get("name", snap["key"]) if snap else None
    platforms = Counter(p["platform"] for p in ctx["posts"])
    lede = (f"{b.fmt(len(ctx['posts']), 0)} unggahan publik terpetakan dalam 24 jam ("
            + ", ".join(f"{k} {v}" for k, v in platforms.most_common()) + "). "
            f"Public Reaction Score (PRS) per isu: {b.PENDING.lower()} (komentar warga belum dihimpun); grafik menampilkan "
            "MAS (Media Agenda Score) judul berita tiap isu sebagai pembanding.")
    if posts:
        lede += (f" Interaksi tertinggi: unggahan {posts[0]['author_handle'] or posts[0]['platform']} "
                 f"({b.fmt(_interaksi(posts[0]), 0)} interaksi).")
    return {"type": "medsos_skor",
            "header": bm._header("PERCAKAPAN MEDIA SOSIAL", f"{b.fmt(len(ctx['posts']), 0)} unggahan publik dalam 24 jam; "
                                 "PRS (Public Reaction Score) per isu belum terhubung", "globe-chat"),
            "lede": lede,
            "rows": [{"label": c["label"], "prs": scores.prs(),
                      "prs_indicative": False, "mas": c["mas"]} for c in sc],
            "viral": {"title": "VIRAL METER HARI INI", "value": round(snap["vm"]) if snap else None,
                      "lead": f"{snap['tier'].capitalize()} ({round(snap['vm'])}/100)." if snap else b.PENDING + ".",
                      "text": f"Viral Meter isu tertinggi edisi ini: {issue}. Viral Meter per unggahan: {b.PENDING.lower()}."
                      if snap else "Viral Meter edisi ini belum tersedia."},
            "posts_title": "UNGGAHAN DENGAN INTERAKSI TERTINGGI",
            "posts": [{"tag": _tag(ctx, p), "account": p["author_handle"] or p["platform"], "when": _post_when(p),
                       "text": b.clip(p["text"], 120),
                       "metrics": (f"Tayang {b.fmt(p['views'], 0)} · " if p["views"] else "") + f"Suka {b.fmt(p['likes'], 0)} · "
                                  f"Komentar {b.fmt(p['comments'], 0)} · Bagikan {b.fmt(p['shares'], 0)}",
                       "vm": None, "narasi": "Belum terukur"} for p in posts[:5]],
            "footnote": f"Sumber: unggahan publik {ctx['window']} yang terpetakan ke isu pemerintah, dihimpun lewat Apify. "
                        "Angka interaksi sesuai yang tercatat saat pengambilan data. Viral Meter dan narasi per unggahan "
                        f"serta komentar warga: {b.PENDING.lower()}."}


def _medsos_lanjutan(ctx: dict) -> dict:
    by_issue = b.by(ctx["posts"], lambda p: p["issue_key"])
    rows = []
    for key, ps in sorted(by_issue.items(), key=lambda x: -max(_interaksi(p) for p in x[1]))[:6]:
        p = max(ps, key=_interaksi)
        rows.append({"isu": ctx["meta"].get(key, {}).get("name", key),
                     "post": f"{p['author_handle'] or p['platform']} · \"{b.clip(p['text'], 110)}\"",
                     "interaksi": b.fmt(_interaksi(p), 0), "vm": None, "narasi": "Belum terukur"})
    week = b.by(ctx["posts_7d"], lambda p: p["published_at"].astimezone(WIB).date())
    peak = max(week.items(), key=lambda x: len(x[1]), default=None)
    notes = [f"{b.fmt(len(ctx['posts']), 0)} unggahan publik dalam 24 jam terpetakan ke {len(by_issue)} isu; "
             f"sepekan terakhir {b.fmt(len(ctx['posts_7d']), 0)} unggahan"
             + (f", terbanyak pada {b.short(peak[0])} ({b.fmt(len(peak[1]), 0)} unggahan)." if peak else "."),
             (f"Komentar warga, PRS (Public Reaction Score), dan narasi unggahan: {b.PENDING.lower()}; angka di halaman ini "
              "hanya volume dan interaksi.")]
    if rows:
        notes.insert(1, f"Interaksi tertinggi ada di isu {rows[0]['isu']} ({rows[0]['interaksi']} interaksi pada satu unggahan).")
    return {"type": "medsos_lanjutan",
            "header": bm._header("PERCAKAPAN MEDIA SOSIAL (LANJUTAN)", "Unggahan dengan interaksi tertinggi per isu; "
                                 "komentar warga belum terhubung", "globe-chat"),
            "comments_title": f"KOMENTAR TERATAS · komentar warga per isu: {b.PENDING.lower()} (komentar belum dihimpun)",
            "comments": [],
            "table_title": "UNGGAHAN TERATAS PER ISU · interaksi terbanyak per isu (suka + komentar + bagikan)",
            "rows": rows,
            "after": f"Viral Meter dan narasi per unggahan: {b.PENDING.lower()}; kolom ditandai — dan \"Belum terukur\".",
            "notes_title": "CATATAN UNTUK BAKOM", "notes": notes,
            "reading_note": "Cara membaca: interaksi = suka + komentar + bagikan yang tercatat saat pengambilan data. "
                            f"PRS (Public Reaction Score) dari komentar warga: {b.PENDING.lower()}. MAS (Media Agenda Score) = "
                            "intensi redaksi judul berita; −100 kontra s.d. +100 pro pemerintah.",
            "footnote": "Kutipan unggahan ditulis apa adanya (tanpa emoji). Sumber: unggahan publik yang dihimpun lewat Apify."}


def _pangsa(ctx: dict) -> dict:
    m = b.mentions(ctx["rows"], ctx["institutions"])
    total = sum(len(rs) for rs in m.values())
    rows = []
    for abbr, rs in sorted(m.items(), key=lambda x: -len(x[1])):
        if (v := _mas(ctx, rs)) is not None and len(rows) < 15:
            rows.append({"label": abbr, "pct": b.pct(len(rs), total), "score": v,
                         **{k: b.counts(rs)[k] for k in ("pos", "neu", "neg")}})
    x_max, x_step = bm._nice(max((r["pos"] + r["neu"] + r["neg"] for r in rows), default=1), 4)
    bullets = [", ".join(f"{r['label']} ({b.fmt(r['pct'])}%)" for r in rows[:4]) + " paling sering disebut."] if rows else []
    pro = sorted(rows, key=lambda r: -r["score"])[:3]
    bullets += ["MAS tertinggi: " + ", ".join(f"{r['label']} ({_s(r['score'])})" for r in pro) + "."] if pro else []
    bakom = next((r for r in rows if r["label"] == "Bakom"), None)
    bullets += [f"Bakom disebut {b.fmt(bakom['pct'])}% dari sebutan lembaga (MAS {_s(bakom['score'])})."] if bakom else []
    return {"title": "2 · PANGSA SUARA KEMENTERIAN/LEMBAGA", "caption": "Persen sebutan · Media Agenda Score (MAS)",
            "score_prefix": "MAS ", "x_max": x_max, "x_step": x_step, "rows": rows, "bullets": bullets}


USULAN = {"title": "USULAN ANALISIS BERIKUTNYA",
          "items": [{"title": "PRS dari komentar warga", "text": "Menghimpun dan melabel komentar warga agar reaksi publik per isu terukur."},
                    {"title": "Viral Meter per unggahan", "text": "Menilai daya sebar tiap unggahan, bukan hanya per isu."},
                    {"title": "Peta jurnalis", "text": "Memetakan penulis yang paling sering menulis tiap isu."},
                    {"title": "Respons resmi", "text": "Membandingkan waktu rilis K/L dengan puncak pemberitaan."}]}


def _tambahan(ctx: dict) -> dict:
    page = bm._tambahan(ctx)
    kp = page["kata_pembingkai"]
    kp["positif"]["title"], kp["negatif"]["title"] = "Judul berita pro", "Judul berita kontra"
    kp["caption"] = "Persen judul yang memuat kata tersebut (batang tipis abu-abu = persen di kubu lawan)."
    pro = [r["word"] for r in kp["positif"]["rows"][:3]]
    kontra = [r["word"] for r in kp["negatif"]["rows"][:3]]
    page["header"] = bm._header("ANALISIS TAMBAHAN", (f"Judul pro paling sering memuat \"{', '.join(pro)}\"; judul kontra "
                                                     f"\"{', '.join(kontra)}\"") if pro and kontra
                                else "Kata pembingkai judul dan pangsa suara lembaga", "search")
    page["pangsa_suara"], page["usulan"] = _pangsa(ctx), USULAN
    page.pop("intro")
    page["footnote"] = ("Sumber: judul dan cuplikan berita daring 24 jam (edisi tertutup). Pangsa suara dihitung dari sebutan "
                        "nama lembaga; satu berita bisa menyebut lebih dari satu lembaga.")
    return page


def _priority(c: dict) -> str:
    return "Prioritas Tinggi" if c["mas"] < -10 else "Prioritas Sedang" if c["porsi"] >= 10 else "Prioritas Rendah"


def _rekomendasi(ctx: dict) -> list[dict]:
    order = {"Prioritas Tinggi": 0, "Prioritas Sedang": 1, "Prioritas Rendah": 2}
    named = sorted(_scored(ctx)[:10], key=lambda c: (order[_priority(c)], c["mas"]))
    cards = [{"cluster": c["label"], "priority": _priority(c),
              "tujuan": f"Menekan porsi judul kontra ({b.fmt(c['shares']['neg'])}%) pada {c['label']}.",
              "pesan_kunci": f"Sampaikan data resmi {', '.join(c['kl'])} tentang {c['label']}.",
              "kanal": ", ".join(c["outlets"]) or "-", "juru_bicara": "; ".join(c["kl"]),
              "waktu": "≤ 24 jam" if _priority(c) == "Prioritas Tinggi" else "≤ 72 jam",
              "kpi": f"MAS {c['label']} naik dari {_s(c['mas'])} pada edisi berikutnya.",
              "_ctx": b.grounding(c["rows"], 6)} for c in named]
    return [{"type": "rekomendasi",
             "header": bm._header("REKOMENDASI KOMUNIKASI BAKOM" + (" (LANJUTAN)" if k else ""),
                                  "Rekomendasi per isu" + (" (lanjutan)" if k else "") + ": prioritas dari MAS dan porsi berita", "flag"),
             "intro": "Versi lengkap dari kotak Arahan di halaman Ringkasan Eksekutif. Prioritas berdasarkan MAS (judul "
                      "berita) dan porsi pemberitaan; PRS belum terhubung." if k == 0 else None,
             "cards": cards[k:k + 5],
             "footnote": "Rekomendasi ini bahan pertimbangan pimpinan, bukan keputusan; dasar data: MAS dan porsi berita "
                         "edisi ini. " + READ}
            for k in range(0, max(len(cards), 1), 5)]


def _sumber_kredit(ctx: dict, pages: list[dict]) -> dict:
    page = bm._sumber_kredit(ctx, pages)
    t3 = ctx["t3"]
    page["data"] = {"title": "DATA DAN IKON",
                    "text": f"Berita daring {ctx['window']} (edisi tertutup) dihimpun pipeline Bakom COMINT (RSS, Google News, "
                            "GDELT); intensi redaksi (MAS) dari label stance Jev per judul dan cuplikan; unggahan media sosial "
                            f"lewat Apify. PRS dan komentar warga: {b.PENDING.lower()}. Peta Tokoh 3 bulan ({t3['span']}): "
                            f"{WEEKS} pekan dan {MONTHS} bulan @ {MONTH_D} hari ke belakang dari penutupan edisi; data pipeline "
                            f"tersedia sejak {t3['first_label']}, pekan dan bulan sebelumnya ditandai —. Ikon seksi: ikon garis "
                            "Bakom COMINT."}
    return page


# ---------------------------------------------------------------------------- Peta Tokoh 3 bulan: SQL aggregates

def jabatan_of(position: str) -> str:
    """'Kepala Bakom (27 Apr–2 Okt 2026)' -> 'Kepala Bakom': successive holders share one jabatan."""
    return re.sub(r"\s*\(.*\)\s*$", "", position or "").strip()


def _gov(officials: list[dict]) -> list[dict]:
    return [o for o in officials if o["institution_abbr"] not in NOT_GOV and not o["position"].lower().startswith("eks ")]


def _cluster_case(params: dict) -> str:
    """clusters.media_cluster in SQL: the first rule whose issues list the article's issue_key (and keywords match)."""
    parts = []
    for i, rule in enumerate(cl.MEDIA):
        params[f"ci{i}"], params[f"ck{i}"] = rule["issues"], rule["key"]
        kw = ""
        if rule.get("keywords"):
            params[f"cw{i}"] = pg_regex(cl._MEDIA_PAT[rule["key"]])
            kw = f" and (title || ' ' || coalesce(snippet, '')) ~* %(cw{i})s"
        parts.append(f"when issue_key = any(%(ci{i})s::text[]){kw} then %(ck{i})s")
    params["clain"] = cl.ISU_LAIN["key"]
    return "case " + " ".join(parts) + " else %(clain)s end"


def pg_regex(rx: re.Pattern) -> str:
    r"""A build_common/clusters pattern for Postgres: the (?<!\w) (?!\w) guards become the word boundaries \m \M
    (same matches for names and keywords that begin and end with a letter or digit, and far cheaper in Postgres)."""
    return rx.pattern.replace(r"(?<!\w)", r"\m").replace(r"(?!\w)", r"\M")


def variants(rx: re.Pattern) -> list[str]:
    r"""The names a build_common._words pattern matches, single-spaced: r'(?<!\w)(?:Prabowo\s+Subianto|Prabowo)(?!\w)'
    -> ['Prabowo Subianto', 'Prabowo'] (the guards around a title, b.ALIAS_PRE / b.ALIAS_POST, are dropped)."""
    pat = rx.pattern.replace(b.ALIAS_PRE, "").replace(b.ALIAS_POST, "")
    alts = pat.removeprefix(r"(?<!\w)(?:").removesuffix(r")(?!\w)").split("|")
    return [re.sub(r"\\(.)", r"\1", a.replace(r"\s+", " ")) for a in alts]


def _sql(officials: list[dict], gov: list[dict], start: datetime, end: datetime, weights: dict) -> tuple[str, dict]:
    """One pass per article: the full names of every official are matched and blanked first, then the names of the
    government officials are matched on the rest (build_common.mentions); each match is looked up by its text, which is
    far cheaper in Postgres than one regex per official."""
    names = [(v, jabatan_of(o["position"])) for o in gov for v in variants(o["pattern"])]
    allfull = "|".join(f"(?:{pg_regex(o['full'])})" for o in officials)
    # Postgres lookbehinds are slow, so the titles lose their ALIAS_PRE guard and a title after a guard word ("mantan
    # Kapolri", "Wakil Menko Pangan" unless that is a title itself) is blanked with the full names instead
    anypat = "|".join(f"(?:{pg_regex(o['pattern']).replace(b.ALIAS_PRE, '')})" for o in gov)
    titles = [t for o in gov for t in o.get("titles", [])]
    after: dict[tuple, list[str]] = {}
    for w in b.ALIAS_PREFIXES:
        after.setdefault(tuple(t for t in titles if f"{w} {t}" not in titles), []).append(w)
    prefixed = "|".join(rf"\m(?:{'|'.join(ws)})\s+{pg_regex(b._words(list(ts)))}" for ts, ws in after.items() if ts)
    p = {"nv": [n for n, _ in names], "nj": [j for _, j in names], "wo": list(weights), "ww": list(weights.values()),
         "start": start, "end": end, "allfull": allfull, "anypat": anypat, "capfull": f"({allfull})", "cappat": f"({anypat})",
         "blank": f"{allfull}|{prefixed}" if prefixed else allfull}
    case = _cluster_case(p)
    sql = f"""
with n(v, jabatan) as (select * from unnest(%(nv)s::text[], %(nj)s::text[])),
w(outlet, w) as (select * from unnest(%(wo)s::text[], %(ww)s::float8[])),
a as (select distinct on (lower(title), lower(coalesce(outlet, ''))) id, title, outlet, published_at, stance,
             title || ' ' || coalesce(snippet, '') as t, {case} as cluster
      from articles where published_at > %(start)s and published_at <= %(end)s and title is not null
      order by lower(title), lower(coalesce(outlet, '')), published_at, id),
x as materialized (select a.*, regexp_replace(a.t, %(blank)s, ' ', 'g') as bt from a where a.t ~ %(anypat)s),
hit as (select x.id, (regexp_matches(x.t, %(capfull)s, 'g'))[1] as v from x
        union all select x.id, (regexp_matches(x.bt, %(cappat)s, 'g'))[1] from x),
m as materialized (
  select distinct n.jabatan, x.id, x.title, x.outlet, x.published_at, x.stance, x.cluster,
         floor(extract(epoch from (%(end)s - x.published_at)) / 604800)::int as wk,
         floor(extract(epoch from (%(end)s - x.published_at)) / 2592000)::int as mo
  from hit join n on n.v = regexp_replace(hit.v, '\\s+', ' ', 'g') join x on x.id = hit.id)
select 'agg' as part, m.jabatan, wk, mo, cluster, count(*) as n, count(stance) as ns,
       count(*) filter (where stance > 0) as npos, count(*) filter (where stance < 0) as nneg,
       sum(w.w * m.stance) as num, sum(w.w) filter (where m.stance is not null) as den,
       null::text as title, null::text as outlet, null::timestamptz as published_at, null::float8 as stance,
       null::text[] as picks
from m left join w on w.outlet = lower(m.outlet) group by m.jabatan, wk, mo, cluster
union all
select 'pick', jabatan, wk, mo, cluster, null, null, null, null, null, null, title, outlet, published_at, stance::float8,
       array_remove(array[case when r_wl = 1 then 'wk_lo' end, case when r_ml = 1 then 'mo_lo' end,
                           case when r_mh = 1 then 'mo_hi' end, case when r_al = 1 then 'all_lo' end,
                           case when r_ah = 1 then 'all_hi' end], null)
from (select m.*, row_number() over (partition by jabatan, wk order by stance, published_at desc) as r_wl,
             row_number() over (partition by jabatan, mo order by stance, published_at desc) as r_ml,
             row_number() over (partition by jabatan, mo order by stance desc, published_at desc) as r_mh,
             row_number() over (partition by jabatan order by stance, published_at desc) as r_al,
             row_number() over (partition by jabatan order by stance desc, published_at desc) as r_ah
      from m where stance is not null) x
where 1 in (r_wl, r_ml, r_mh, r_al, r_ah)
union all
select 'klaster', null, null, floor(extract(epoch from (%(end)s - a.published_at)) / 2592000)::int, cluster, count(*),
       count(stance), null, null, sum(w.w * a.stance), sum(w.w) filter (where a.stance is not null),
       null, null, null, null, null
from a left join w on w.outlet = lower(a.outlet) where cluster <> %(clain)s group by 4, cluster
union all
select 'first', null, null, null, null, null, null, null, null, null, null, null, null, min(published_at), null, null
from articles where published_at > %(start)s and published_at <= %(end)s and stance is not null"""
    return sql, p


def _mas_of(num, den) -> int | None:
    """scores.mas from its SQL sums (sum(weight x stance), sum(weight))."""
    return round(100 * float(num) / float(den)) if den else None


def _add(acc: dict, r: dict) -> None:
    for k in ("n", "ns", "npos", "nneg", "num", "den"):
        acc[k] = acc.get(k, 0) + float(r.get(k) or 0)


def series(rows: list[dict], officials: list[dict], cluster_names: dict[str, str]) -> dict:
    """The SQL rows of _sql (parts agg / pick / klaster / first) -> per jabatan: weeks (oldest first, None = no data),
    months, quarter MAS, cluster shares per month, picked headlines. Pure, so it is tested without a DB."""
    jab: dict[str, dict] = {}
    blank = lambda: {"weeks": [{} for _ in range(WEEKS)], "months": [{} for _ in range(MONTHS)], "all": {},
                     "kl": [{} for _ in range(MONTHS)], "kl_all": {}, "picks": {}}
    klaster, first = {}, None
    for r in rows:
        if r["part"] == "first":
            first = r["published_at"]
            continue
        mo = MONTHS - 1 - r["mo"] if r["mo"] is not None and r["mo"] < MONTHS else None
        if r["part"] == "klaster":
            if mo is not None:
                _add(klaster.setdefault(r["cluster"], {}), r)
            continue
        j = jab.setdefault(r["jabatan"], blank())
        wk = WEEKS - 1 - r["wk"] if 0 <= r["wk"] < WEEKS else None
        if r["part"] == "pick":
            for tag in r["picks"]:
                key = {"wk_lo": ("wk", wk), "mo_lo": ("mo_lo", mo), "mo_hi": ("mo_hi", mo)}.get(tag, (tag, None))
                if key[1] is not None or tag in ("all_lo", "all_hi"):
                    j["picks"][key] = r
            continue
        if wk is not None:
            _add(j["weeks"][wk], r)
        if mo is not None:
            _add(j["months"][mo], r)
            _add(j["all"], r)
            _add(j["kl"][mo].setdefault(r["cluster"], {}), r)
            _add(j["kl_all"].setdefault(r["cluster"], {}), r)
    holders: dict[str, list[dict]] = {}
    for o in _gov(officials):
        holders.setdefault(jabatan_of(o["position"]), []).append(o)
    cell = lambda acc, th: {"mas": _mas_of(acc.get("num"), acc.get("den")), "n": int(acc.get("n", 0)),
                            "ns": int(acc.get("ns", 0)), "npos": int(acc.get("npos", 0)),
                            "nneg": int(acc.get("nneg", 0)), "ind": 0 < acc.get("ns", 0) < th}
    kl = lambda d, th: sorted(({"key": k, "name": cluster_names.get(k, k), **cell(acc, th)} for k, acc in d.items()),
                              key=lambda x: -x["n"])
    out = []
    for name, j in jab.items():
        hs = sorted(holders.get(name, []), key=lambda o: not re.search(r"\d{4}", o["position"]))
        out.append({"jabatan": name, "holders": hs, "holder": " → ".join(o["name"] for o in hs) or name,
                    "photo": hs[-1]["name"] if hs else name, "institution": hs[-1]["institution_abbr"] if hs else None,
                    "weeks": [cell(acc, IND_WEEK) for acc in j["weeks"]],
                    "months": [cell(acc, IND_MONTH) for acc in j["months"]], "all": cell(j["all"], IND_MONTH),
                    "klaster": [kl(d, IND_CELL) for d in j["kl"]], "klaster_all": kl(j["kl_all"], IND_CELL),
                    "picks": j["picks"]})
    out = [t for t in out if t["all"]["n"]]
    out.sort(key=lambda t: (-t["all"]["n"], t["jabatan"]))
    return {"tokoh": out[:TOKOH_3B], "first": first,
            "klaster": {k: _mas_of(acc.get("num"), acc.get("den")) for k, acc in klaster.items()}}


def tokoh_3bulan(con: psycopg.Connection, end: datetime, officials: list[dict], weights: dict) -> dict:
    """Peta Tokoh 3 bulan: 13 weeks and 3 x 30 days back from the edition close, aggregated in SQL."""
    start = end - timedelta(days=7 * WEEKS)
    gov = _gov(officials)
    names = {r["key"]: r["name"] for r in cl.MEDIA} | {cl.ISU_LAIN["key"]: cl.ISU_LAIN["name"]}
    out = {"tokoh": [], "first": None, "klaster": {}}
    if gov:
        sql, p = _sql(officials, gov, start, end, weights)
        out = series(con.execute(sql, p).fetchall(), officials, names)
    day = end.astimezone(WIB).date()
    weeks = [(end - timedelta(days=7 * (WEEKS - i))) for i in range(WEEKS)]
    months = [(end - timedelta(days=MONTH_D * (MONTHS - i)), end - timedelta(days=MONTH_D * (MONTHS - 1 - i)))
              for i in range(MONTHS)]
    first = out["first"].astimezone(WIB).date() if out["first"] else None
    return {**out, "names": names, "week_start": [w.astimezone(WIB).date() for w in weeks],
            "month_spans": [b.span(lo.astimezone(WIB).date(), (hi - timedelta(seconds=1)).astimezone(WIB).date())
                            for lo, hi in months],
            "span": f"{b.short(weeks[0].astimezone(WIB).date())} – {b.short(day)} {day.year}",
            "first_label": f"{b.short(first)} {first.year}" if first else "belum ada"}


# ---------------------------------------------------------------------------- Peta Tokoh 3 bulan: pages

def _fn3(t3: dict) -> str:
    return (f"Sumber: judul dan cuplikan berita daring {t3['span']} (pagi) dari pipeline Bakom COMINT; {WEEKS} pekan dan "
            f"{MONTHS} bulan ({' / '.join(f'Bulan {i + 1} = {s}' for i, s in enumerate(t3['month_spans']))}) ke belakang dari "
            f"penutupan edisi. Data tersedia sejak {t3['first_label']}; pekan dan bulan sebelumnya — (belum ada data). MAS "
            "(Media Agenda Score) tokoh = intensi redaksi judul berita yang menyebut nama pemegang jabatan, berbobot porsi "
            f"berita tiap media; −100 kontra s.d. +100 pro pemerintah. * = indikatif (kurang dari {IND_MONTH} judul berlabel "
            f"per bulan). PRS (Public Reaction Score) dan PTS (Perception Total Score): {b.PENDING.lower()}.")


def _eyebrow3(t3: dict, extra: str = "") -> str:
    return f"PETA TOKOH 3 BULAN · {t3['span'].upper()}{extra}"


def _title_line(text: str, limit: int = 40) -> str:
    """A headline cut to `limit` and broken into two lines near the middle (tokoh_mingguan labels)."""
    s = b.clip(text, limit)
    words = s.split()
    if len(words) < 2:
        return s
    k = min(range(1, len(words)), key=lambda k: abs(len(" ".join(words[:k])) * 2 - len(s)))
    return " ".join(words[:k]) + "\n" + " ".join(words[k:])


def _meta(pick: dict) -> str:
    return f"{b.short(pick['published_at'].astimezone(WIB).date())} · {pick['outlet'] or '-'}"


def _tokoh_3bulan(ctx: dict) -> list[dict]:
    t3 = ctx["t3"]
    tk = [t for t in t3["tokoh"] if t["all"]["mas"] is not None]
    return [_peta3(ctx, tk), _bulanan(t3, tk), _mingguan(t3, tk), _klaster3(t3, tk), *_profil(t3, tk), _arahan3(t3, tk),
            _pts(t3, tk)]


def _peta3(ctx: dict, tk: list[dict]) -> dict:
    t3 = ctx["t3"]
    hub = tk[0] if tk else None
    used = Counter(k["key"] for t in tk for k in t["klaster_all"][:12 if t is hub else 3]
                   if k["key"] != cl.ISU_LAIN["key"] and t3["klaster"].get(k["key"]) is not None)
    ks = [k for k, _ in used.most_common(14)]
    nodes, edges = [], []
    cy = CY14
    for i, k in enumerate(ks):
        x, y = bm._ring(len(ks), i, 125, 92, cy=cy)
        v = t3["klaster"][k]
        nodes.append({"id": f"k-{k}", "kind": "klaster", "name": t3["names"][k], "label": t3["names"][k], "sublabel": None,
                      "count": None, "value": v, "score": v, "initials": None, "x": x, "y": y, "hub": False})
    outer = [t for t in tk if t is not hub]
    hub_id = None
    for t in tk:
        x, y = (0.5, round(cy / 841.9, 3)) if t is hub else bm._ring(len(outer), outer.index(t), 222, 158, cy=cy)
        m = t["all"]["mas"]
        nodes.append({"id": "j-" + re.sub(r"[^a-z0-9]+", "-", t["jabatan"].lower()).strip("-"), "kind": "tokoh",
                      "name": t["photo"], "label": t["jabatan"], "sublabel": f"MAS {_s(m)}", "count": None, "value": None,
                      "score": m, "initials": None, "x": x, "y": y, "hub": t is hub})
        hub_id = nodes[-1]["id"] if t is hub else hub_id
        for k in t["klaster_all"][:12 if t is hub else 3]:
            if k["key"] in ks:
                edges.append({"source": nodes[-1]["id"], "target": f"k-{k['key']}",
                              "weight": 1 + round(5 * k["n"] / max(t["all"]["n"], 1)), "tone": charts.tone(k["mas"])})
    bullets = []
    if hub:
        top = next((k for k in hub["klaster_all"] if k["key"] in ks), None)
        bullets.append({"lead": hub["jabatan"], "text": f"terhubung ke {sum(e['source'] == hub_id for e in edges)} klaster, "
                        f"{hub['all']['n']} berita" + (f"; terbanyak di {top['name']} ({round(100 * top['n'] / hub['all']['n'])}%)."
                                                       if top else ".")})
    for t in sorted(tk, key=lambda t: t["all"]["mas"])[:1]:
        k = t["klaster_all"][0]
        bullets.append({"lead": t["jabatan"], "text": f"MAS terendah ({_s(t['all']['mas'])}); "
                        f"{round(100 * k['n'] / t['all']['n'])}% judul di {k['name']}."})
    for k in ks[:2]:
        who = [t["jabatan"] for t in tk if any(x["key"] == k for x in t["klaster_all"][:3])][:3]
        bullets.append({"lead": t3["names"][k], "text": f"mengikat {', '.join(who)}; MAS klaster {_s(t3['klaster'][k])}."})
    lo = min(tk, key=lambda t: t["all"]["mas"]) if tk else None
    hi = max(tk, key=lambda t: t["all"]["mas"]) if tk else None
    lede = (f"Selama {t3['span']}, judul berita yang menyebut {len(tk)} jabatan pemerintah dihimpun per pekan dan per bulan. "
            f"Data pipeline tersedia sejak {t3['first_label']}, sehingga pekan dan bulan sebelumnya belum terisi (—).")
    if lo and hi:
        lede += (f" MAS tiga bulan tertinggi pada {hi['jabatan']} ({_s(hi['all']['mas'])}) dan terendah pada "
                 f"{lo['jabatan']} ({_s(lo['all']['mas'])}).")
    return {"type": "peta_tokoh", "header": bm._header(_eyebrow3(t3), (f"{hub['jabatan']} menjadi simpul utama; judul "
                                                                      f"tentang {lo['jabatan']} paling kontra") if hub and lo
                                                       else "Peta tokoh tiga bulan", "users"),
            "lede": lede,
            "intro": "Lingkaran dalam = klaster isu (angka = MAS klaster). Lingkaran luar = jabatan; warna bingkai = MAS "
                     "selama 3 bulan. Garis makin tebal bila jabatan makin sering disebut di klaster itu; warna garis = MAS "
                     "judul jabatan di klaster tersebut: hijau = cenderung pro (di atas +20), abu-abu = berimbang, merah = "
                     "cenderung kontra (di bawah −10).",
            "bullets_bottom": 54,
            "network": {"cluster_value": "score", "compact": True, "nodes": nodes, "edges": edges},
            "bullets": bullets,
            "footnote": "Klaster = klaster Media Summary. Foto: Wikimedia Commons (kredit di halaman Sumber); inisial = foto "
                        "tidak tersedia. " + _fn3(t3)}


def _bulanan(t3: dict, tk: list[dict]) -> dict:
    rows = []
    for t in tk:
        m = t["months"]
        lo = t["picks"].get(("mo_lo", MONTHS - 1))
        trig = (f"{b.clip(lo['title'], 80)} ({lo['outlet'] or '-'}, {b.short(lo['published_at'].astimezone(WIB).date())})"
                if lo else "Belum ada judul berlabel")
        r = {"jabatan": t["jabatan"], "holder": t["holder"], "m1": m[0]["mas"], "ind1": m[0]["ind"], "m2": m[1]["mas"],
             "ind2": m[1]["ind"], "m3": m[2]["mas"], "ind3": m[2]["ind"], "trigger": trig}
        if r["m1"] is not None and r["m3"] is not None:
            r["delta"] = r["m3"] - r["m1"]
        rows.append(r)
    rows.sort(key=lambda r: (r.get("delta") is None, r.get("delta", 0), r["m3"] if r["m3"] is not None else 999))
    full = [r for r in rows if r.get("delta") is not None]
    title = (f"{len(full)} jabatan dengan data tiga bulan; terdalam {full[0]['jabatan']} ({_s(full[0]['delta'])} poin)" if full
             else f"MAS bulan ketiga: {len(rows)} jabatan; bulan pertama dan kedua belum ada data pipeline")
    cols = [{"label": "Tokoh"}, {"label": "Pemegang jabatan (sesuai daftar pejabat)"}]
    cols += [{"label": f"Bulan {i + 1}", "sub": s} for i, s in enumerate(t3["month_spans"])]
    cols += [{"label": "Selisih", "sub": "Bln 3−1"}, {"label": "Pemicu utama bulan ketiga"}]
    return {"type": "tokoh_bulanan", "header": bm._header(_eyebrow3(t3), title, "users"), "columns": cols, "rows": rows,
            "footnote": "Urut dari penurunan terbesar (— = belum ada data). Pemicu = judul paling kontra bulan ketiga. Warna "
                        "sel: hijau = cenderung pro (di atas +20), abu-abu = berimbang, merah = cenderung kontra (di bawah "
                        "−10). " + _fn3(t3)}


def _mingguan(t3: dict, tk: list[dict]) -> dict:
    sel = sorted(tk, key=lambda t: (-sum(w["mas"] is not None for w in t["weeks"]), -t["all"]["n"]))[:8]
    panels = []
    for t in sel:
        pts = [{"v": w["mas"], "hollow": True} if w["ind"] else {"v": w["mas"]} for w in t["weeks"]]
        have = [i for i, p in enumerate(pts) if p["v"] is not None]
        ann = []
        if have:
            i = min(have, key=lambda i: pts[i]["v"])
            pick = t["picks"].get(("wk", i))
            if pick:
                ann.append({"i": i, "text": _title_line(pick["title"]), "above": pts[i]["v"] < 0})
        panels.append({"title": t["jabatan"], "points": pts, "annotations": ann})
    ws = t3["week_start"]
    return {"type": "tokoh_mingguan",
            "header": bm._header(_eyebrow3(t3), f"MAS (Media Agenda Score) mingguan {len(sel)} jabatan; data pipeline mulai "
                                 f"{t3['first_label']}", "users"),
            "intro": f"Pita abu-abu = berimbang (−10 s.d. +20). Titik berongga = pekan indikatif (kurang dari {IND_WEEK} judul "
                     "berlabel). Label = judul paling kontra pada pekan MAS terendah. Sumbu: awal pekan; pekan tanpa data "
                     "tidak bertitik.",
            "x_labels": {str(i): b.short(ws[i]) for i in (0, 4, 8, WEEKS - 1)}, "panels": panels, "footnote": _fn3(t3)}


def _klaster3(t3: dict, tk: list[dict]) -> dict:
    sel = tk[:8]
    rows = [{"tokoh": t["jabatan"],
             "months": [[{"pct": round(100 * k["n"] / max(t["months"][i]["n"], 1)), "klaster": k["name"], "mas": k["mas"],
                          "ind": k["ind"]} for k in t["klaster"][i] if k["mas"] is not None][:3] for i in range(MONTHS)]}
            for t in sel]
    notes = []
    for t in sel[:4]:
        last = next((i for i in range(MONTHS - 1, -1, -1) if t["klaster"][i]), None)
        if last is None:
            continue
        ks = t["klaster"][last]
        n = max(t["months"][last]["n"], 1)
        text = f"bulan {last + 1}: {round(100 * ks[0]['n'] / n)}% judul di klaster {ks[0]['name']} (MAS {_s(ks[0]['mas'])})"
        if len(ks) > 1:
            text += f", disusul {ks[1]['name']} ({round(100 * ks[1]['n'] / n)}%)"
        notes.append({"lead": t["jabatan"], "text": text + "."})
    top = sel[0] if sel else None
    return {"type": "tokoh_klaster",
            "header": bm._header(_eyebrow3(t3), f"Klaster tempat tiap jabatan disebut; {top['jabatan']} paling banyak di "
                                 f"{top['klaster_all'][0]['name']}" if top else "Klaster per jabatan", "users"),
            "intro": "Tiga klaster teratas per jabatan per bulan. Persentase = porsi judul jabatan di klaster itu; angka "
                     "berwarna = MAS (Media Agenda Score) judul jabatan di klaster tersebut. — = belum ada data.",
            "columns": ["Tokoh"] + [f"Bulan {i + 1} · {s}" for i, s in enumerate(t3["month_spans"])],
            "rows": rows, "notes_title": "CARA MEMBACA PERGESERAN", "notes": notes,
            "footnote": f"* = indikatif (kurang dari {IND_CELL} judul berlabel di klaster itu). " + _fn3(t3)}


def _profil(t3: dict, tk: list[dict]) -> list[dict]:
    sel = sorted(tk, key=lambda t: t["all"]["mas"])[:8]
    cards = []
    for t in sel:
        a = t["all"]
        kl = "; ".join(f"{k['name']} {round(100 * k['n'] / a['n'])}%" for k in t["klaster_all"][:3])
        text = (f"Dalam tiga bulan ({t3['span']}), {a['n']} judul berita menyebut {t['jabatan']} ({t['holder']}); "
                f"{a['npos']} pro, {a['nneg']} kontra, sisanya netral. MAS tiga bulan {_s(a['mas'])}.")
        ws = [(i, w["mas"]) for i, w in enumerate(t["weeks"]) if w["mas"] is not None]
        if ws:
            i, v = min(ws, key=lambda x: x[1])
            text += f" Pekan dengan MAS terendah mulai {b.short(t3['week_start'][i])} ({_s(v)})."
        text += f" Data pipeline tersedia sejak {t3['first_label']}."
        heads = []
        for key, tone, ok in ((("all_lo", None), "Kontra", lambda s: s < 0), (("all_hi", None), "Pro", lambda s: s > 0)):
            pk = t["picks"].get(key)
            if pk and ok(pk["stance"]):
                heads.append({"tone": tone, "title": b.clip(pk["title"], 110), "meta": _meta(pk)})
        cards.append({"jabatan": t["jabatan"], "holder": t["holder"],
                      "months": [{"mas": m["mas"], "ind": m["ind"]} for m in t["months"]], "klaster": kl or "-",
                      "text": text, "headlines": heads})
    pages = []
    for k in range(0, 8, 4):
        part = cards[k:k + 4]
        names = [c["jabatan"] for c in part]
        vals = [t["all"]["mas"] for t in sel[k:k + 4]]
        title = (", ".join(names[:-1]) + f" dan {names[-1]}: MAS tiga bulan {_s(min(vals))} s.d. {_s(max(vals))}") if part else "Profil jabatan"
        pages.append({"type": "tokoh_profil", "header": bm._header(_eyebrow3(t3, " · PROFIL"), title, "users"),
                      "cards": part,
                      "footnote": "Profil = rangkuman 3 bulan dari judul berita; label Pro/Kontra = intensi redaksi judul. "
                                  "Urut dari MAS terendah. " + _fn3(t3)})
    return pages


def _arahan3(t3: dict, tk: list[dict]) -> dict:
    sel = sorted(tk, key=lambda t: t["all"]["mas"])[:10]
    rows = []
    for n, t in enumerate(sel):
        a, m3 = t["all"], t["months"][MONTHS - 1]["mas"]
        k = next((x["name"] for x in t["klaster_all"] if x["key"] != cl.ISU_LAIN["key"]), "isu lain")
        last = next((w for w in reversed(t["weeks"]) if w["mas"] is not None), None)
        who = f"Humas {t['institution']}" if t["institution"] else "Juru bicara terkait"
        rows.append({"tokoh": t["jabatan"],
                     "kondisi": f"MAS tiga bulan {_s(a['mas'])}, bulan ketiga {_s(m3)}; {a['nneg']} dari {a['n']} judul kontra.",
                     "arahan": f"{who} menyiapkan data dan juru bicara untuk judul kontra di klaster {k}; pantau MAS "
                               f"mingguan (pekan terakhir {_s(last['mas'] if last else None)}).",
                     "priority": n < 3 and a["mas"] < 20})
    return {"type": "tokoh_arahan",
            "header": bm._header(_eyebrow3(t3, " · ARAHAN"), "Prioritas komunikasi dua pekan ke depan: "
                                 + ", ".join(r["tokoh"] for r in rows if r["priority"]) if any(r["priority"] for r in rows)
                                 else "Arahan per jabatan", "users"),
            "columns": ["Tokoh", "Kondisi narasi 3 bulan", "Arahan"], "rows": rows,
            "footnote": "Krem = prioritas utama (tiga MAS terendah di bawah +20). Arahan disusun dari pola pemberitaan 3 bulan; "
                        f"uji ulang dengan pemantauan harian. PRS dan PTS: {b.PENDING.lower()}."}


def _pts(t3: dict, tk: list[dict]) -> dict:
    prs = scores.prs()
    rows = [{"tokoh": t["jabatan"], "values": [[t["all"]["mas"], t["all"]["ind"]], [prs, False]] + [[None, False]] * 4}
            for t in sorted(tk, key=lambda t: t["all"]["mas"])]
    return {"type": "tokoh_pts",
            "header": bm._header("PETA TOKOH 3 BULAN · PTS (PERCEPTION TOTAL SCORE)",
                                 "PTS belum dapat dihitung: PRS (Public Reaction Score) warganet belum terhubung; MAS media terisi",
                                 "users"),
            "lede": f"PTS (Perception Total Score) menggabungkan arah pemberitaan media, MAS (Media Agenda Score), dan reaksi "
                    f"warganet, PRS (Public Reaction Score), dengan bobot setara. PRS: {b.PENDING.lower()} (komentar warganet "
                    f"belum dihimpun), sehingga PTS belum dapat dihitung dan ditandai —. Kolom MAS media terisi dari judul "
                    f"berita {t3['span']} untuk {len(rows)} jabatan.",
            "columns": ["Tokoh (jabatan)", "MAS media", "PRS warganet", "PTS 3 bulan"]
                       + [f"PTS {s}" for s in t3["month_spans"]],
            "rows": rows,
            "reading_note": "Cara membaca: PTS = ½ MAS + ½ PRS. Hijau = pro (≥ +20 tua, ≥ +10 muda), merah = kontra (≤ −20 tua, "
                            "≤ −10 muda), abu-abu = berimbang; — = belum dapat dihitung.",
            "footnote": _fn3(t3)}

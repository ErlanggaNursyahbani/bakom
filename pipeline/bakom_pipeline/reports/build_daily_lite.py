"""Daily Brief Lite data from the DB, in the shape of tests/fixtures/reports/daily_lite_26okt.json (the contract).

Window: the closed edition D = D-1 07:00 -> D 07:00 WIB (build_common.edition_end, as the dashboard), for news and
social posts alike. Viral Meter, tier and level come from issue_snapshots; sentiment from articles.sentiment; MAS from
scores.mas. PRS needs comment data that does not exist yet (scores.prs() is None), so the quadrant runs on MAS
(axis "mas") and PRS stays out of titles and narrative; social tone, statement quotes and the social side of the
sentiment page carry PENDING or null. Sentences are deterministic facts that writer.py may rewrite (the worker runs
it; this module does not).
"""
import statistics
from datetime import date, timedelta

import psycopg

from ..config import WIB
from . import build_common as b
from . import charts, scores
from .build_daily import WHEN, _issue, _issue_line, _owners

TABLE_PAGES = (3, 3, 4)  # rows per "Tabel Isu Siaga & Waspada" page; the rest go to the short table
KRITIS = 8  # "Isu Kritis" pages: the highest Viral Meter issues
QUADRANT = {"krisis": "Krisis Prioritas", "amplifikasi": "Amplifikasi", "pantau": "Pantau & Peluang",
            "peluang": "Pantau & Peluang"}
MAS_NOTE = ("Cara membaca: MAS (Media Agenda Score) = arah judul berita, berbobot porsi tiap media dalam 30 hari, "
            "−100 kontra s.d. +100 pro pemerintah. PRS (Public Reaction Score, dari komentar warga): "
            f"{b.PENDING.lower()} (—).")


def build(con: psycopg.Connection, day: str | date, params: dict | None = None) -> dict:
    """worker.BUILDERS entry; the Lite card asks for nothing but the date, so params is unused."""
    day = b.as_day(day)
    end = b.edition_end(day)
    start = end - timedelta(hours=24)
    meta = b.issues(con)
    rows = b.articles(con, start, end)
    officials = b.officials(con)
    hits = b.mentions(rows, officials + [i for i in b.institutions(con) if i["abbr"] == "Bakom"])
    bakom = {o["slug"] for o in officials if o["institution_abbr"] == "Bakom"} | {"Bakom"}
    formula = con.execute("""select provenance->>'formula' as f from issue_snapshots
                             where edition_date = %s and provenance ? 'formula' limit 1""", (day,)).fetchone()
    return compose({
        "day": day, "end": end, "start": start, "meta": meta, "rows": rows,
        "snaps": [s for s in b.snapshots(con, day) if s["key"] in meta],
        "posts": [p for p in b.social(con, start, end) if p["issue_key"] in meta],
        "weights": scores.outlet_weights(con, end), "formula": formula and formula["f"],
        "presiden": hits.get("prabowo-subianto", []),
        "bakom": list({a["id"]: a for k in bakom for a in hits.get(k, [])}.values())})


build_daily_lite = build  # `python -m bakom_pipeline report --kind daily_lite`


def compose(ctx: dict) -> dict:
    """The report from the edition's rows (no DB): see build() for the keys of ctx."""
    day, end, start = ctx["day"], ctx["end"], ctx["start"]
    issue_rows = [a for a in ctx["rows"] if a["issue_key"] in ctx["meta"]]
    by_issue, posts_by = b.by(issue_rows, lambda a: a["issue_key"]), b.by(ctx["posts"], lambda p: p["issue_key"])
    iss = []
    for s in ctx["snaps"]:
        i = _issue(s, ctx["meta"][s["key"]], by_issue.get(s["key"], []), posts_by.get(s["key"], []))
        mas = scores.mas(i["rows"], ctx["weights"])
        iss.append({**i, "mas": mas, "stance": _stance(mas), "prs": scores.prs(),
                    "level": "Siaga" if s["level"] == "Siaga" else "Waspada" if s["vm"] >= 55 else "Pantau"})
    ctx = {**ctx, "iss": iss, "issue_rows": issue_rows, "as_of": b.as_of_label(end), "prev": b.short(day - timedelta(days=1)),
           "period": f"{b.short(start.astimezone(WIB).date())} {start.astimezone(WIB):%H.%M} – "
                     f"{b.short(day)} {end.astimezone(WIB):%H.%M} WIB"}
    pages = [_ringkasan(ctx), _media(ctx), _viral_meter(ctx), _kuadran(ctx), _sentimen(ctx), *_tabel(ctx),
             *[_kritis(ctx, i, k + 1, min(KRITIS, len(iss))) for k, i in enumerate(iss[:KRITIS])]]
    t = end.astimezone(WIB)
    return {"kind": "daily_lite", "date": day.isoformat(), "date_label": b.date_label(day), "data_as_of": ctx["as_of"],
            "classification": "DOKUMEN INTERNAL", "title": "Daily Brief Lite",
            "cover": {"lede": _lede(ctx),
                      "data_label": f"DATA PER {t.day} {b.MON[t.month - 1].upper()} {t.year}, PUKUL {t:%H.%M} WIB",
                      "data_note": f"Berita daring dan media sosial {ctx['period']} · {len(iss)} isu"},
            "pages": pages, "_sumber": b.sources([(i["label"], i["rows"], i["posts"]) for i in iss])}


# ---------------------------------------------------------------------------- helpers

def _stance(mas: int | None) -> str | None:
    """Headline stance in words from MAS (the table's "sikap"; PRS takes over once comment data exists)."""
    if mas is None:
        return None
    return ("kontra kuat" if mas <= -30 else "cenderung kontra" if mas <= -10 else "berimbang" if mas < 10
            else "cenderung pro" if mas < 30 else "pro kuat")


def _mas(i: dict) -> str:
    return "belum ada" if i["mas"] is None else b.signed(i["mas"])


def _vm(i: dict) -> str:
    return b.fmt(i["vm"])


def _names(parts: list[str]) -> str:
    """'a', 'a dan b', 'a, b, dan c'."""
    return parts[0] if len(parts) == 1 else " dan ".join(parts) if len(parts) == 2 else f"{', '.join(parts[:-1])}, dan {parts[-1]}"


def _counted(iss: list[dict], value) -> str:
    """'a (1), b (2), dan c (3)'."""
    return _names([f"{i['short']} ({value(i)})" for i in iss])


def _fit(parts: list[str], n: int, sep: str = ", ", end: str = ".") -> str:
    """As many parts as fit in n characters, joined."""
    out = ""
    for p in parts:
        nxt = f"{out}{sep}{p}" if out else p
        if len(nxt) + len(end) > n:
            break
        out = nxt
    return out + end if out else ""


def _moves(iss: list[dict]) -> tuple[dict | None, dict | None]:
    """(biggest rise, biggest drop) against the previous edition."""
    moved = [i for i in iss if i["vm_prev"] is not None]
    up = max(moved, key=lambda i: i["vm"] - i["vm_prev"], default=None)
    down = min(moved, key=lambda i: i["vm"] - i["vm_prev"], default=None)
    return (up if up and up["vm"] > up["vm_prev"] else None), (down if down and down["vm"] < down["vm_prev"] else None)


def _levels(iss: list[dict]) -> dict:
    return {lv: sum(i["level"] == lv for i in iss) for lv in ("Siaga", "Waspada", "Pantau")}


def _ranked(i: dict) -> list[dict]:
    """The issue's top articles, those that link to the outlet itself first (Google News redirects last)."""
    return sorted([a for a in b.top_articles(i["rows"], 20) if a.get("url")], key=lambda a: b.direct_url(a) is None)


def _links(i: dict, n: int) -> list[dict]:
    """Link text = the address without scheme; a Google News redirect shows outlet and title instead."""
    return [{"text": b.clip(a["url"].split("://", 1)[-1] if b.direct_url(a) else f"{a['outlet']}: {a['title']}", 68),
             "url": a["url"]} for a in _ranked(i)[:n]]


def _home(i: dict) -> dict:
    a = next(iter(_ranked(i)), None)
    if not a:
        return {"text": b.PENDING, "url": ""}
    return {"text": b.host(a["url"]) if b.direct_url(a) else a["outlet"], "url": a["url"]}


def _isu(i: dict, n: int) -> str:
    top = b.top_articles(i["rows"], 1)
    return b.clip(f"{i['label']}: {top[0]['title']}" if top else i["label"], n)


def _neg_top(i: dict) -> dict | None:
    neg = b.top_articles([a for a in i["rows"] if a["sentiment"] == "negatif"], 1)
    return neg[0] if neg else None


def _src(ctx: dict) -> str:
    return f"Sumber: berita daring dan unggahan media sosial {ctx['period']}."


# ---------------------------------------------------------------------------- pages

def _lede(ctx: dict) -> str:
    iss = ctx["iss"]
    if not iss:
        return f"Belum ada isu dengan Viral Meter untuk edisi {b.short(ctx['day'])}: {b.PENDING.lower()}."
    lv = _levels(iss)
    top = _names([f"{i['label']} ({_vm(i)})" for i in iss[:3]])
    return (f"{len(iss)} isu pemerintah dipantau dari {b.fmt(len(ctx['issue_rows']), 0)} berita daring dalam 24 jam. "
            f"Viral Meter tertinggi: {top}. {lv['Siaga']} isu Siaga, {lv['Waspada']} isu Waspada, {lv['Pantau']} isu Pantau.")


def _ringkasan(ctx: dict) -> dict:
    iss, day = ctx["iss"], ctx["day"]
    lv = _levels(iss)
    temuan, title, intinya = [], "Ringkasan edisi", f"Intinya: {_lede(ctx)}"
    if iss:
        top = iss[0]
        title = (f"{top['label']} memimpin Viral Meter ({_vm(top)}); {lv['Siaga']} isu Siaga, "
                 f"{lv['Waspada']} isu Waspada, {lv['Pantau']} isu Pantau")
        intinya = (f"Intinya: dari {len(iss)} isu, {top['label']} memimpin Viral Meter ({_vm(top)}; zona "
                   f"{ {'tinggi': 'merah', 'sedang': 'kuning', 'rendah': 'abu-abu'}[top['tier']] }). "
                   + " ".join(f"{i['label']} di posisi {k} ({_vm(i)})." for k, i in zip(("kedua", "ketiga"), iss[1:3]))
                   + f" {lv['Siaga']} isu Siaga, {lv['Waspada']} isu Waspada, {lv['Pantau']} isu Pantau.")
        temuan.append({"label": "Viral Meter tertinggi",
                       "text": _fit([f"{i['label']} {_vm(i)} ({b.fmt(len(i['rows']), 0)} berita)" for i in iss[:3]], 260)})
        up, down = _moves(iss)
        moves = ([f"{up['label']} naik ke {_vm(up)} (kemarin {b.fmt(up['vm_prev'])})"] if up else []) + \
                ([f"{down['label']} turun ke {_vm(down)} (kemarin {b.fmt(down['vm_prev'])})"] if down else [])
        if moves:
            temuan.append({"label": f"Perubahan vs {ctx['prev']}", "text": "; ".join(moves) + "."})
        scored = sorted([i for i in iss if i["mas"] is not None], key=lambda i: i["mas"])
        if scored:
            temuan.append({"label": "Arah judul berita",
                           "text": "MAS (Media Agenda Score) paling kontra: "
                                   + _fit([f"{i['label']} ({_mas(i)})" for i in scored[:3]], 140, end="")
                                   + f". Paling pro: {scored[-1]['label']} ({_mas(scored[-1])})."})
    c = b.counts(ctx["issue_rows"])
    sh = b.shares(c)
    temuan.append({"label": "Sentimen berita",
                   "text": f"{b.fmt(sh['pos'])}% positif, {b.fmt(sh['neu'])}% netral, {b.fmt(sh['neg'])}% negatif "
                           f"dari {b.fmt(c['labelled'], 0)} berita isu pemerintah berlabel."})
    busiest = max(iss, key=lambda i: len(i["posts"]), default=None)
    temuan.append({"label": "Media sosial",
                   "text": f"{b.fmt(len(ctx['posts']), 0)} unggahan publik terpetakan ke isu dalam 24 jam"
                           + (f"; terbanyak {busiest['label']} ({b.fmt(len(busiest['posts']), 0)} unggahan)"
                              if busiest and busiest["posts"] else "")
                           + f". Nada unggahan dan PRS: {b.PENDING.lower()}."})
    items = [{"when": f"{b.DAYS[day.weekday()]} {b.short(day)}, {WHEN[i['tier']]}",
              "text": b.clip(f"{i['label']}: data resmi {', '.join(_owners(i)[:3])}; jawab "
                             f"{b.fmt(i['counts']['neg'], 0)} berita bernada negatif.", 130),
              "owners": _owners(i), "_ctx": b.grounding(i["rows"], 4)} for i in iss[:5]]
    return {"type": "lite_ringkasan", "eyebrow": "RINGKASAN EKSEKUTIF", "title": b.clip(title, 110),
            "intinya": b.clip(intinya, 480), "temuan": temuan[:5],
            "arahan": {"title": "ARAHAN TINDAKAN BAKOM · 24–72 JAM", "items": items},
            "footnote": f"{_src(ctx)} {len(iss)} isu dipantau. Viral Meter dijelaskan di halaman Peta Isu · Viral Meter. "
                        f"PRS (Public Reaction Score, dari komentar warga): {b.PENDING.lower()}."}


def _donut(items: list[tuple[str, int]], total: int) -> list[dict]:
    """Top 9 by count + 'Isu lain', percent of total."""
    items = sorted([x for x in items if x[1]], key=lambda x: -x[1])
    rest = sum(n for _, n in items[9:])
    return ([{"label": label, "pct": b.pct(n, total)} for label, n in items[:9]]
            + ([{"label": "Isu lain", "pct": b.pct(rest, total)}] if rest else []))


def _media(ctx: dict) -> dict:
    iss = ctx["iss"]
    n_online, n_social = len(ctx["issue_rows"]), len(ctx["posts"])
    online = sorted([i for i in iss if i["rows"]], key=lambda i: -len(i["rows"]))
    social = sorted([i for i in iss if i["posts"]], key=lambda i: -len(i["posts"]))
    span = f"{b.short(ctx['day'] - timedelta(days=1))}–{b.short(ctx['day'])}"
    panels = [
        {"title": f"Media Online · {span}", "center": "Online", "center_sub": span,
         "bars_title": "Porsi & sentimen topik di media daring",
         "donut": _donut([(i["short"], len(i["rows"])) for i in online], n_online),
         "bars": [{"label": i["short"], "pct": b.pct(len(i["rows"]), n_online),
                   **{k: round(v) for k, v in i["shares"].items()}} for i in online[:10]]},
        {"title": "Media Sosial · 24 jam", "center": "Media", "center_sub": "Sosial",
         "bars_title": "Porsi topik di media sosial (nada belum terukur)",
         "donut": _donut([(i["short"], len(i["posts"])) for i in social], n_social),
         "bars": [{"label": i["short"], "pct": b.pct(len(i["posts"]), n_social), "pos": None, "neu": None, "neg": None}
                  for i in social[:10]]}]
    neg = sorted([i for i in iss if i["counts"]["neg"]], key=lambda i: -i["counts"]["neg"])
    news = lambda i: b.fmt(len(i["rows"]), 0)
    share = lambda i: f"{b.fmt(b.pct(len(i['posts']), n_social))}%"
    bullets = []
    if online:
        text = f"{online[0]['short']} paling banyak diberitakan ({news(online[0])} berita)"
        text += f", disusul {_counted(online[1:3], news)}." if online[1:] else "."
        if neg:
            text += f" Paling banyak berita negatif: {_counted(neg[:3], lambda i: b.fmt(i['counts']['neg'], 0))}."
        bullets.append({"label": "Online:", "text": b.clip(text, 230)})
    if social:
        text = f"{social[0]['short']} paling ramai ({share(social[0])} dari {b.fmt(n_social, 0)} unggahan)"
        text += f", disusul {_counted(social[1:3], share)}." if social[1:] else "."
        bullets.append({"label": "Media sosial:", "text": b.clip(f"{text} Nada unggahan: {b.PENDING.lower()}.", 230)})
    top = max(ctx["posts"], key=lambda p: p["views"], default=None)
    if top and top["views"]:
        bullets.append({"label": "Video:", "text": b.clip(
            f"unggahan {top['platform'].capitalize()} soal {ctx['meta'][top['issue_key']]['short']} ditonton "
            f"{b.fmt(top['views'], 0)} kali ({b.fmt(top['likes'], 0)} suka): “{b.clip(top['text'], 90)}”", 230)})
    on, so = _names([i["short"] for i in online[:3]]) if online else "", _names([i["short"] for i in social[:2]]) if social else ""
    lead = " ".join(([f"Media daring paling banyak memberitakan {on}."] if on else [])
                    + ([f"Media sosial paling ramai soal {so}."] if so else []))
    title = (f"Berita menyorot {on}" + (f"; warganet ramai soal {so}" if so else "")) if on else "Porsi isu di media daring dan media sosial"
    return {"type": "lite_media", "eyebrow": "MEDIA MONITORING", "title": b.clip(title, 110), "panels": panels,
            "side": {"lead": b.clip(lead or b.PENDING, 150), "bullets": bullets},
            "caption": f"Diagram perbandingan isu pemerintah di Media Online & Media Sosial ({ctx['period']})",
            "footnote": "Persentase = porsi ekspos suatu isu terhadap seluruh berita/unggahan yang terpetakan ke isu "
                        "(diagram menampilkan 9 terbesar; sisanya \"Isu lain\"; batang = 10 terbesar). "
                        f"{_src(ctx)} Warna batang media daring = sentimen judul berita; nada unggahan media sosial: "
                        f"{b.PENDING.lower()} (batang abu-abu)."}


def _viral_meter(ctx: dict) -> dict:
    iss = ctx["iss"]
    up, down = _moves(iss)
    changes = []
    if iss:
        t = iss[0]
        changes.append({"lead": f"{t['short']} {_vm(t)}.",
                        "text": f"Tertinggi edisi ini ({t['trend'].lower()}): {b.fmt(len(t['rows']), 0)} berita dari "
                                f"{b.fmt(len({a['outlet'] for a in t['rows']}), 0)} media dalam 24 jam."})
    for i, verb in ((up, "naik"), (down, "turun")):
        if i and i is not (iss[0] if iss else None):
            changes.append({"lead": f"{i['short']} {verb} ke {_vm(i)}.",
                            "text": f"Kemarin {b.fmt(i['vm_prev'])}; {b.fmt(len(i['rows']), 0)} berita 24 jam."})
    if iss:
        tiers = {t: sum(i["tier"] == t for i in iss) for t in ("tinggi", "sedang", "rendah")}
        new = [i["short"] for i in iss if i["vm_prev"] is None]
        changes.append({"lead": "Sebaran zona.",
                        "text": f"{tiers['tinggi']} isu merah (di atas 72), {tiers['sedang']} kuning (55–72), "
                                f"{tiers['rendah']} abu-abu." + (f" Baru dipantau: {_names(new[:4])}." if new else "")})
    title = ((f"{iss[0]['short']} memimpin Viral Meter ({_vm(iss[0])})"
              + (f"; {up['short']} naik paling tajam" if up else "") + (f", {down['short']} turun" if down else ""))
             if iss else "Viral Meter per isu")
    formula = f": {ctx['formula']}" if ctx.get("formula") else ""
    return {"type": "lite_viral_meter", "eyebrow": "PETA ISU · VIRAL METER", "title": b.clip(title, 110),
            "prev_label": ctx["prev"],
            "issues": [{"label": i["label"], "vm": i["vm"], "prev": i["vm_prev"]} for i in iss],
            "reading": {"title": "Cara membaca Viral Meter",
                        "text": "Viral Meter ibarat speedometer isu, angkanya 0 sampai 100. Makin besar, makin banyak "
                                "diberitakan dan makin cepat bertambah. Dihitung dari porsi dan jangkauan berita daring "
                                "serta lonjakannya dibanding hari-hari sebelumnya."},
            "changes": changes[:4],
            "footnote": f"Viral Meter edisi {ctx['as_of']}{formula}. Penanda garis = posisi edisi {ctx['prev']}. "
                        f"{len(iss)} isu dipantau."}


def _kuadran(ctx: dict) -> dict:
    """axis "mas": PRS has no comment data yet (handover-laporan-v2.md), so the map runs on headline stance."""
    iss = [i for i in ctx["iss"] if i["mas"] is not None]
    median = round(statistics.median(i["vm"] for i in ctx["iss"]), 1) if ctx["iss"] else 0.0
    quad = {}
    for i in iss:
        quad.setdefault(QUADRANT[charts.quadrant_of(i["mas"], i["vm"], median)], []).append(i)
    posisi = [{"label": q, "text": _fit([f"{i['short']} (VM {_vm(i)}; MAS {_mas(i)})" for i in quad[q]], 230)}
              for q in dict.fromkeys(QUADRANT.values()) if q in quad]
    kontra = sum(i["mas"] < 0 for i in iss)
    amp = [i["short"] for i in quad.get("Amplifikasi", [])]
    title = (f"MAS (Media Agenda Score) negatif di {kontra} dari {len(iss)} isu"
             + (f"; {_names(amp[:3])} di Amplifikasi" if amp else ""))
    return {"type": "lite_kuadran", "eyebrow": "PETA KUADRAN TOPIK · MAS (MEDIA AGENDA SCORE) × VIRAL METER",
            "title": b.clip(title, 110), "axis": "mas", "median_vm": median,
            "points": [{"label": i["short"], "vm": i["vm"], "x": float(i["mas"]), "indicative": False,
                        "volume": len(i["rows"])} for i in iss],
            "reading": {"title": "Cara membaca peta ini",
                        "text": "Makin ke atas, makin viral. Sumbu mendatar = MAS (Media Agenda Score): arah judul "
                                "berita (kanan = pro, kiri = kontra pemerintah). Besar lingkaran = jumlah berita 24 jam."},
            "posisi": posisi,
            "footnote": "Sumbu X = MAS (Media Agenda Score): arah judul berita per isu, berbobot porsi tiap media dalam "
                        f"30 hari, −100 kontra s.d. +100 pro pemerintah. Sumbu Y = Viral Meter {ctx['as_of']}. Garis "
                        f"tengah = median Viral Meter {len(ctx['iss'])} isu ({b.fmt(median)}) dan MAS 0. Ukuran "
                        f"lingkaran = jumlah berita 24 jam. PRS (Public Reaction Score, dari komentar warga): "
                        f"{b.PENDING.lower()}."}


def _subject(title: str, rows: list[dict], n: int) -> dict:
    """Sentiment of the headlines naming one subject; social tone is pending, so the ring is online only."""
    sh = b.shares(b.counts(rows))
    pick = lambda s: [b.clip(a["title"], 95) + " (Media Online)" for a in b.top_articles([a for a in rows if a["sentiment"] == s], n)]
    return {"title": title, "pos": sh["pos"], "neg": sh["neg"], "neu": sh["neu"],
            "online": {"pos": sh["pos"], "neg": sh["neg"]}, "social": None,
            "positives": pick("positif"), "negatives": pick("negatif")}


def _sentimen(ctx: dict) -> dict:
    pres, bak = _subject("SENTIMEN TERHADAP PRESIDEN PRABOWO", ctx["presiden"], 3), _subject("SENTIMEN TERHADAP BAKOM RI", ctx["bakom"], 2)
    word = lambda rows: b.sentiment_label(b.counts(rows)).lower()
    return {"type": "lite_sentimen", "eyebrow": "SENTIMEN",
            "title": b.clip(f"Presiden: berita {word(ctx['presiden'])} ({b.fmt(pres['pos'])}% positif, "
                            f"{b.fmt(pres['neg'])}% negatif); Bakom: berita {word(ctx['bakom'])}", 110),
            "subjects": [pres, bak],
            "footnote": f"Sentimen judul berita daring {ctx['period']} yang menyebut Presiden "
                        f"({b.fmt(len(ctx['presiden']), 0)} berita) atau Bakom ({b.fmt(len(ctx['bakom']), 0)} berita). "
                        f"Sentimen media sosial: {b.PENDING.lower()}; lingkaran = Media Online saja."}


def _row(i: dict, no: int) -> dict:
    return {"no": no, "vm": i["vm"], "mas": i["mas"], "prs": i["prs"], "prs_indicative": False,
            "stance": i["stance"], "level": i["level"]}


def _ringkasan_isu(i: dict) -> str:
    c, top = i["counts"], b.top_articles(i["rows"], 2)
    s = (f"{b.fmt(len(i['rows']), 0)} berita dari {b.fmt(len({a['outlet'] for a in i['rows']}), 0)} media dalam 24 jam"
         + (f"; {b.fmt(i['shares']['pos'])}% positif, {b.fmt(i['shares']['neg'])}% negatif" if c["labelled"] else "")
         + (f"; porsi judul kontra {b.fmt(i['kontra'])}%" if i["kontra"] is not None else "") + ".")
    for a in top:
        s += f" {a['outlet']}: “{b.clip(a['title'], 110)}”."
    return b.clip(s, 300)  # writer limit 350; the 4-row page needs the margin


def _tabel(ctx: dict) -> list[dict]:
    iss, pages, k = ctx["iss"], [], 0
    chunks = []
    for n in TABLE_PAGES:
        if iss[k:k + n]:
            chunks.append((k, iss[k:k + n]))
        k += n
    for p, (first, chunk) in enumerate(chunks):
        pages.append({
            "type": "lite_tabel_isu", "eyebrow": f"TABEL ISU SIAGA & WASPADA · {p + 1}/{len(chunks)}",
            "title": b.clip(f"Isu {first + 1}–{first + len(chunk)} menurut Viral Meter: {_names([i['short'] for i in chunk])}", 110),
            "rows": [{**_row(i, first + j + 1),
                      "isu": _isu(i, 75),
                      "ringkasan": _ringkasan_isu(i), "narasumber": [], "sumber": _links(i, 2),
                      "_ctx": b.grounding(i["rows"], 6)}
                     for j, i in enumerate(chunk)],
            "footnote": f"Viral Meter 0–100 ({ctx['as_of']}). Siaga = Viral Meter di atas 72 dan porsi judul kontra "
                        "≥60%, atau Viral Meter ≥60 dan porsi kontra ≥50%; Waspada = Viral Meter ≥55; Pantau = di bawah "
                        f"55. Sikap = arah judul berita menurut MAS. Narasumber: {b.PENDING.lower()}. {MAS_NOTE}"})
    rest = iss[sum(TABLE_PAGES):]
    if rest:
        lv = _levels(rest)
        worst = min((i for i in rest if i["mas"] is not None), key=lambda i: i["mas"], default=None)
        pages.append({
            "type": "lite_tabel_ringkas", "eyebrow": "TABEL ISU RINGKAS · WASPADA & PANTAU",
            "title": b.clip(f"{len(rest)} isu lain: {lv['Waspada']} Waspada, {lv['Pantau']} Pantau"
                            + (f"; judul paling kontra: {worst['short']} (MAS {_mas(worst)})" if worst else ""), 110),
            "rows": [{**_row(i, sum(TABLE_PAGES) + j + 1), "isu": i["label"], "ringkasan": _issue_line(i, 190),
                      "sumber": _home(i), "_ctx": b.grounding(i["rows"], 3)}
                     for j, i in enumerate(rest)],
            "footnote": f"Level: Waspada = Viral Meter ≥55; Pantau = di bawah 55. Urutan menurut Viral Meter. {MAS_NOTE}"})
    return pages


def _kritis(ctx: dict, i: dict, k: int, n: int) -> dict:
    sh, top, neg = i["shares"], b.top_articles(i["rows"], 1), _neg_top(i)
    prev = f"kemarin {b.fmt(i['vm_prev'])}" if i["vm_prev"] is not None else "baru dipantau"
    analisis = [f"{i['level']} ({_vm(i)}; {prev}). {b.fmt(len(i['rows']), 0)} berita dari "
                f"{b.fmt(len({a['outlet'] for a in i['rows']}), 0)} media dalam 24 jam"
                + (f"; {b.fmt(sh['pos'])}% positif, {b.fmt(sh['neg'])}% negatif." if i["counts"]["labelled"] else ".")]
    if i["mas"] is not None:
        analisis.append(f"MAS (Media Agenda Score) {_mas(i)}: judul berita {i['stance']}."
                        + (f" Judul teratas: “{b.clip(top[0]['title'], 150)}” ({top[0]['outlet']})." if top else ""))
    risk = f"Risiko: judul paling kritis “{b.clip(neg['title'], 150)}” ({neg['outlet']})." if neg else "Belum ada berita bernada negatif."
    if i["posts"]:
        p = max(i["posts"], key=lambda p: p["views"])
        risk += f" {b.fmt(len(i['posts']), 0)} unggahan media sosial; teratas ditonton {b.fmt(p['views'], 0)} kali."
    analisis.append(risk)
    kl = ", ".join(_owners(i)[:3])
    outlets = ", ".join(i["top_outlets"])
    rek = [f"{kl}: sampaikan data resmi terbaru soal {i['short']} {WHEN[i['tier']]}" + (f", lewat {outlets}." if outlets else ".")]
    if neg:
        rek.append(f"Jawab sorotan “{b.clip(neg['title'], 90)}” dengan fakta; jangan mengulang bingkai judulnya.")
    elif top:
        rek.append(f"Perkuat yang sudah diberitakan: “{b.clip(top[0]['title'], 100)}”.")
    rek.append(f"Indikator: porsi berita negatif di bawah {b.fmt(sh['neg'])}% dan Viral Meter di bawah {_vm(i)} "
               "pada edisi berikutnya.")
    return {"type": "lite_isu_kritis", "eyebrow": f"ISU KRITIS {k}/{n}", "title": "ANALISIS & REKOMENDASI",
            "headline": _isu(i, 120), "_ctx": b.grounding(i["rows"], 8), "vm": i["vm"], "mas": i["mas"], "prs": i["prs"], "prs_indicative": False,
            "analisis": [b.clip(t, 300) for t in analisis], "rekomendasi": [b.clip(t, 200) for t in rek],
            "footnote": f"Data {ctx['as_of']}. Sumber: tautan di Tabel Isu; berita daring dan unggahan publik "
                        f"{ctx['period']}. Gauge = Viral Meter isu. {MAS_NOTE}"}

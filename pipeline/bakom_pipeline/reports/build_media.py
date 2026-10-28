"""Media Summary (kind 'media') and Media Summary MBG/BGN (kind 'mbg') data from the DB, in the shape of
tests/fixtures/reports/{media,mbg}_20okt.json (docs/reports/page-types.md).

media: government news of the last 48 h (articles with a tracked issue or Jev about_government >= 0.5), grouped into
the clusters of clusters.MEDIA; 8-day timeline. mbg: MBG news of the last 7 days (issue 'mbg' or the MBG keywords),
grouped into clusters.MBG sub-clusters; 30-day context over whatever days exist. Sentiment = articles.sentiment (Jev);
social posts carry no sentiment label yet, so social tone is reported as pending.
"""
import math
import re
from collections import Counter
from datetime import date, datetime, time, timedelta

import psycopg

from ..config import WIB
from ..issues import match_issues
from . import assets, writer
from . import build_common as b
from . import clusters as cl

ORG = {"org": "BADAN KOMUNIKASI PEMERINTAH RI", "unit": "Kedeputian I — Monitoring & Narasi"}
CFG = {
    "media": {"title": "Media Summary", "class": "DOKUMEN INTERNAL", "accent": "gold", "focus_h": 48, "days": 8,
              "footer": "BAKOM RI - Kedeputian I - Media Summary - Halaman {n} dari {total}", "word": "Klaster",
              "cluster_word": "klaster isu", "per_page": 7, "per_cluster": 2},
    "mbg": {"title": "Media Summary MBG/BGN", "class": "DOKUMEN TERBATAS", "accent": "teal", "focus_h": 168, "days": 7,
            "footer": "BAKOM RI · Media Summary MBG/BGN - {date} · Halaman {n} dari {total}", "word": "Sub-klaster",
            "cluster_word": "sub-klaster", "per_page": 7, "per_cluster": 3},
}
LEGEND = {"neg": "Negatif/kontra", "neu": "Netral", "pos": "Positif/pro"}
LEGEND3 = {"neg": "Negatif", "neu": "Netral", "pos": "Positif"}
JENIS = [("publik", "Media publik", "ANTARA, RRI, TVRI, InfoPublik"),
         ("swasta", "Media nasional swasta", "portal berita nasional dan daerah"),
         ("pemerintah", "Situs pemerintah", "domain .go.id"),
         ("internasional", "Media berbahasa Inggris", "media internasional dan edisi Inggris")]
SHARE_COLORS = ["neg", "orange", "teal", "navy", "gold"]


def build(con: psycopg.Connection, day: str | date, kind: str = "media") -> dict:
    ctx = context(con, day, kind)
    cfg, day, days, end = ctx["cfg"], ctx["day"], ctx["days"], ctx["end"]
    pages = [_ringkasan(ctx)]
    if kind == "mbg":
        pages.append(_ringkasan_sentimen(ctx))
    pages += [_peta_sentimen(ctx), _analisis_klaster(ctx), *_berita_kunci(ctx), _linimasa(ctx), _per_klaster(ctx)]
    if kind == "mbg":
        pages.append(_konteks(ctx))
    pages += [_peta_tokoh(ctx), _tokoh_rincian(ctx), _peta_kanal(ctx), _kanal_rincian(ctx), _medsos(ctx)]
    pages += [_tambahan(ctx)] if kind == "media" else [_sebaran(ctx), _pangsa_page(ctx)]
    pages += [*_rekomendasi(ctx), *_sumber_tautan(ctx, pages), _sumber_kredit(ctx, pages)]
    cover = {**ORG, "eyebrow": "MEDIA SUMMARY" if kind == "mbg" else None,
             "title": "MBG/BGN" if kind == "mbg" else "Media Summary", "date_label": b.date_label(day),
             "lede": _lede(ctx),
             "period_note": f"Cakupan: media daring nasional{' dan media berbahasa Inggris' if kind == 'mbg' else ' dan media sosial'}. "
                            f"Fokus {ctx['period']}; tren {b.span(days[0], day)} {day.year}. Waktu dalam WIB."}
    data = {"kind": kind, "date": day.isoformat(), "date_label": b.date_label(day), "data_as_of": b.as_of_label(end),
            "classification": cfg["class"], "title": cfg["title"], "footer": cfg["footer"], "accent": cfg["accent"],
            "cover": cover, "pages": pages,
            "_sumber": b.sources([(c["label"], c["rows"], []) for c in ctx["clusters"]]
                                 + [("Media sosial", [], ctx["posts"])], n_posts=8)}
    return writer.write(data)


def context(con: psycopg.Connection, day: str | date, kind: str) -> dict:
    """Corpus, clusters and windows of one edition: what every page (and reports/media_sync.py) reads."""
    cfg = CFG[kind]
    day = b.as_day(day)
    end = b.as_of(con, day)
    start = end - timedelta(hours=cfg["focus_h"])
    days = b.day_range(day, cfg["days"])
    ctx_start = min(start, datetime.combine(days[0], time(0), WIB)) if kind == "media" else end - timedelta(days=30)
    every = [a for a in b.articles(con, ctx_start, end) if _in_corpus(a, kind)]
    for a in every:
        a["cluster"] = cl.mbg_cluster(b.text(a)) if kind == "mbg" else cl.media_cluster(a["issue_key"], b.text(a))
    rows = [a for a in every if a["published_at"] > start]
    posts = [p for p in b.social(con, end - timedelta(days=7), end)
             if kind == "media" or p["issue_key"] == "mbg" or match_issues(p["text"] or "", {"mbg"})]
    meta = b.issues(con)
    ctx = {"kind": kind, "cfg": cfg, "day": day, "end": end, "start": start, "days": days, "rows": rows,
           "every": every, "posts": [p for p in posts if p["published_at"] > start], "posts_7d": posts, "meta": meta, "clusters": _clusters(rows, kind, meta),
           "officials": b.officials(con), "institutions": b.institutions(con),
           "period": f"{b.span(start.astimezone(WIB).date(), day)} {day.year}"}
    ctx["tokoh"] = _tokoh(ctx)
    return ctx


def build_media(con: psycopg.Connection, day: str) -> dict:
    return build(con, day, "media")


def build_mbg(con: psycopg.Connection, day: str) -> dict:
    return build(con, day, "mbg")


# ---------------------------------------------------------------------------- corpus and aggregates

def _in_corpus(a: dict, kind: str) -> bool:
    if kind == "mbg":
        return a["issue_key"] == "mbg" or bool(match_issues(b.text(a), {"mbg"}))
    return a["issue_key"] is not None or (a["about_gov"] or 0) >= 0.5


def _stat(rows: list[dict]) -> dict:
    c = b.counts(rows)
    return {"rows": rows, "counts": c, "shares": b.shares(c), "score": b.score(c) or 0}


def _clusters(rows: list[dict], kind: str, meta: dict) -> list[dict]:
    """Cluster stats, porsi desc, the catch-all last."""
    g = b.by(rows, lambda a: a["cluster"]["key"])
    out = []
    for key, rs in g.items():
        rule = rs[0]["cluster"]
        kl = sorted({k for a in rs for k in (meta.get(a["issue_key"], {}).get("responsible_kl") or [])})
        outlets = Counter(a["outlet"] for a in rs if a["outlet"])
        out.append({**_stat(rs), "key": key, "label": rule["name"], "short": rule.get("short", rule["name"]),
                    "porsi": b.pct(len(rs), len(rows)), "kl": ["BGN"] if kind == "mbg" else kl[:4] or ["Bakom"],
                    "outlets": [o for o, _ in outlets.most_common(3)]})
    lain = {cl.ISU_LAIN["key"], cl.MBG_LAIN["key"]}
    return sorted(out, key=lambda c: (c["key"] in lain, -len(c["rows"])))


def _named(ctx: dict) -> list[dict]:
    lain = {cl.ISU_LAIN["key"], cl.MBG_LAIN["key"]}
    return [c for c in ctx["clusters"] if c["key"] not in lain]


def _tokoh(ctx: dict) -> list[dict]:
    """Officials named in the focus articles, most mentioned first."""
    m = b.mentions(ctx["rows"], ctx["officials"])
    by_slug = {o["slug"]: o for o in ctx["officials"]}
    out = [{**_stat(rs), "slug": s, "name": by_slug[s]["name"], "role": by_slug[s]["position"]} for s, rs in m.items()]
    return sorted(out, key=lambda t: -len(t["rows"]))


def _overall(ctx: dict, title: str, pro_word: str) -> dict:
    s = _stat(ctx["rows"])
    sh = s["shares"]
    return {"title": title, "pos": sh["pos"], "neu": sh["neu"], "neg": sh["neg"], "score": s["score"],
            "score_caption": "Score Narasi Positif",
            "legend": {"pos": f"Positif / pro {pro_word}", "neu": "Netral", "neg": f"Negatif / kontra {pro_word}"},
            "bullets": [f"Score Narasi Positif = persen berita positif dikurangi persen berita negatif ({b.signed(s['score'])}).",
                        f"{b.fmt(len(ctx['rows']), 0)} berita, {b.fmt(s['counts']['labelled'], 0)} berlabel sentimen."]}


def _header(eyebrow: str, title: str, icon: str) -> dict:
    return {"eyebrow": eyebrow, "title": title, "icon": icon}


def _src(ctx: dict, extra: str = "") -> str:
    topic = "tentang MBG/BGN " if ctx["kind"] == "mbg" else ""
    return f"Sumber: berita daring {topic}{ctx['period']}{extra}. Sentimen dari pelabel Jev pipeline Bakom COMINT."


def _nice(v: float, steps: int = 5) -> tuple[int, int]:
    """(max, step) with a round step for an axis up to v."""
    raw = max(v, 1) / steps
    mag = 10 ** math.floor(math.log10(raw))
    step = next(m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw)
    step = max(1, int(step))
    return int(math.ceil(max(v, 1) / step) * step), step


def _bullets(a: dict) -> list[str]:
    """Up to two sentences of the snippet (no snippet: no bullets)."""
    parts = [s.strip() for s in re.split(r"(?<=[.!?])\s+", a["snippet"] or "") if len(s.strip()) > 20]
    return [b.clip(p, 220) for p in parts[:2]]


def _sent(a: dict) -> str:
    return {"positif": "Positif", "negatif": "Negatif"}.get(a.get("sentiment") or "", "Netral")


# ---------------------------------------------------------------------------- pages

def _lede(ctx: dict) -> str:
    s = _stat(ctx["rows"])
    named = _named(ctx)
    if not named:
        return f"Belum ada berita yang terpetakan untuk periode {ctx['period']}."
    best = max(named, key=lambda c: c["score"])
    worst = min(named, key=lambda c: c["score"])
    return (f"{b.fmt(len(ctx['rows']), 0)} berita dalam periode {ctx['period']}, Score Narasi Positif "
            f"{b.signed(s['score'])}. Paling positif: {best['label']} ({b.signed(best['score'])}); paling kritis: "
            f"{worst['label']} ({b.signed(worst['score'])}).")


def _ringkasan(ctx: dict) -> dict:
    named, kind = _named(ctx), ctx["kind"]
    temuan = []
    if named:
        best, worst = max(named, key=lambda c: c["score"]), min(named, key=lambda c: c["score"])
        temuan.append({"label": "Peta sentimen", "text": f"Narasi paling positif ada di {best['label']} "
                       f"({b.signed(best['score'])}); paling kritis di {worst['label']} ({b.signed(worst['score'])})."})
        temuan.append({"label": "Klaster isu" if kind == "media" else "Sub-klaster",
                       "text": ", ".join(f"{c['label']} ({b.fmt(c['porsi'])}%)" for c in named[:3]) + " paling banyak diberitakan."})
    if ctx["tokoh"]:
        t = ctx["tokoh"][0]
        temuan.append({"label": "Tokoh", "text": f"{t['name']} paling sering disebut ({b.fmt(len(t['rows']), 0)} berita, "
                                                  f"skor {b.signed(t['score'])})."})
    outlets = _outlets(ctx)
    if outlets:
        o = outlets[0]
        temuan.append({"label": "Kanal media", "text": f"{o['name']} memuat berita terbanyak ({o['n']}, skor {b.signed(o['score'])})."})
    temuan.append({"label": "Media sosial", "text": f"{b.fmt(len(ctx['posts']), 0)} unggahan publik; nada unggahan: "
                                                   f"{b.PENDING.lower()}."})
    items = []
    for c in sorted(named, key=lambda c: c["score"])[:5]:
        lead = f"{c['short']}:" if kind == "mbg" else ("≤ 24 jam" if c["score"] < -10 else "≤ 72 jam")
        tail = ("≤ 24 jam" if c["score"] < -10 else "≤ 72 jam") if kind == "mbg" else " · ".join(c["kl"])
        items.append({"lead": lead, "text": f"{c['label']}: {b.fmt(c['shares']['neg'])}% berita negatif dari "
                                            f"{b.fmt(len(c['rows']), 0)} berita (skor {b.signed(c['score'])}).", "tail": tail})
    return {"type": "ringkasan_eksekutif", "header": _header("RINGKASAN EKSEKUTIF", _title_overall(ctx), "lightbulb"),
            "lede": _lede(ctx), "temuan_kunci": temuan[:5],
            "arahan": {"title": "ARAHAN / REKOMENDASI BAKOM · 24–72 JAM",
                       "note": f"rincian per {ctx['cfg']['cluster_word']} di halaman Rekomendasi", "items": items},
            "footnote": _src(ctx), "intro": None}


def _title_overall(ctx: dict) -> str:
    s = _stat(ctx["rows"])["score"]
    mood = "positif" if s > 20 else "kritis" if s < -10 else "berimbang"
    return f"Narasi media {mood}: Score Narasi Positif {b.signed(s)}"


def _ringkasan_sentimen(ctx: dict) -> dict:
    nat = [a for a in ctx["rows"] if a["lang"] != "en"]
    intl = [a for a in ctx["rows"] if a["lang"] == "en"]

    def row(label, rs, total=False):
        s = _stat(rs)
        return {"label": label, "pos": s["shares"]["pos"], "neg": s["shares"]["neg"], "neu": s["shares"]["neu"],
                "score": s["score"], "is_total": total}
    pos = b.top_articles([a for a in ctx["rows"] if a["sentiment"] == "positif"], 3)
    neg = b.top_articles([a for a in ctx["rows"] if a["sentiment"] == "negatif"], 3)
    return {"type": "ringkasan_sentimen", "header": _header("RINGKASAN SENTIMEN", _title_overall(ctx), "pie"),
            "table": {"title": f"RINGKASAN SENTIMEN · {ctx['period'].upper()}",
                      "columns": ["Klaster", "Positif", "Negatif", "Netral", "Score"],
                      "rows": [row("MEDIA NASIONAL", nat), row("MEDIA INTERNASIONAL", intl), row("TOTAL", ctx["rows"], True)]},
            "table_note": f"Media internasional = media berbahasa Inggris ({len(intl)} berita).",
            "overall": _overall(ctx, "SENTIMEN SECARA KESELURUHAN", "program"),
            "top_isu": {"title": "TOP ISU", "positif": [{"title": a["title"], "sources": a["outlet"] or "-"} for a in pos],
                        "negatif": [{"title": a["title"], "sources": a["outlet"] or "-"} for a in neg]},
            "footnote": _src(ctx), "intro": None}


def _peta_sentimen(ctx: dict) -> dict:
    kind = ctx["kind"]
    rows = sorted(ctx["clusters"], key=lambda c: -c["score"])
    chart = {"title": None if kind == "mbg" else f"SCORE NARASI POSITIF PER KLASTER ISU · {ctx['period']}",
             "score_header": "Score Narasi Positif", "porsi_header": "Porsi berita", "legend": LEGEND,
             "rows": [{"pos": round(c["shares"]["pos"]), "neu": round(c["shares"]["neu"]), "neg": round(c["shares"]["neg"]),
                       "score": c["score"], "porsi": c["porsi"], "label": c["label"]} for c in rows]}
    bullets = [f"{c['label']} ({b.signed(c['score'])}): {b.fmt(c['shares']['neg'])}% berita negatif."
               for c in sorted(_named(ctx), key=lambda c: c["score"])[:3]] if kind == "mbg" else []
    top = rows[0]["label"] if rows else "-"
    return {"type": "peta_sentimen",
            "header": _header("PETA SENTIMEN" + (" PER SUB-KLASTER" if kind == "mbg" else ""),
                              f"{top} paling positif", "pie"),
            "intro": f"{len(rows)} {ctx['cfg']['cluster_word']} disusun dari kata kunci judul dan cuplikan berita." if kind == "mbg" else None,
            "overall": None if kind == "mbg" else _overall(ctx, "SECARA KESELURUHAN", "pemerintah"),
            "chart": chart, "bullets": bullets,
            "reading_note": "Cara membaca: batang merah = porsi berita negatif, abu-abu = netral, hijau = positif; "
                            "angka kanan = Score Narasi Positif (positif − negatif).",
            "footnote": _src(ctx)}


def _headline(rs: list[dict], sentiment: str) -> str:
    a = b.top_articles([x for x in rs if x["sentiment"] == sentiment], 1)
    return f"{a[0]['title']} ({a[0]['outlet']})" if a else "-"


def _analisis_klaster(ctx: dict) -> dict:
    s = _stat(ctx["rows"])
    word = ctx["cfg"]["word"]
    return {"type": "analisis_klaster",
            "header": _header("ANALISIS " + word.upper() + (" TOPIK" if ctx["kind"] == "media" else ""),
                              f"{len(ctx['clusters'])} {ctx['cfg']['cluster_word']} menurut porsi pemberitaan", "list"),
            "intro": f"Urutan menurut porsi pemberitaan {ctx['period']}; narasi = judul teratas tiap {ctx['cfg']['cluster_word']}.",
            "columns": [word, "Porsi", "Score Narasi Positif", "Narasi positif utama", "Narasi kritis utama"],
            "clusters": [{"label": c["label"], "porsi": c["porsi"], "score": c["score"],
                          "narasi_positif": _headline(c["rows"], "positif"), "narasi_kritis": _headline(c["rows"], "negatif")}
                         for c in ctx["clusters"]],
            "total": {"title": "TOTAL SENTIMEN " + ("48 JAM" if ctx["kind"] == "media" else "SEPEKAN"), "label": "TOTAL",
                      "pos": s["shares"]["pos"], "neu": s["shares"]["neu"], "neg": s["shares"]["neg"], "score": s["score"]},
            "footnote": _src(ctx)}


def _key_articles(ctx: dict) -> list[tuple[str | None, dict, dict]]:
    """(group, cluster, article) for the berita kunci pages: top articles per cluster; mbg national then English."""
    out = []
    groups = [("1. MEDIA NASIONAL", lambda a: a["lang"] != "en"), ("2. MEDIA INTERNASIONAL", lambda a: a["lang"] == "en")] \
        if ctx["kind"] == "mbg" else [(None, lambda a: True)]
    for group, keep in groups:
        for c in _named(ctx):
            for a in b.top_articles([a for a in c["rows"] if keep(a)], ctx["cfg"]["per_cluster"]):
                out.append((group, c, a))
    return out


def _berita_kunci(ctx: dict) -> list[dict]:
    arts, n = _key_articles(ctx), ctx["cfg"]["per_page"]
    pages = []
    for k in range(0, max(len(arts), 1), n):
        sections, seen_group = [], set()
        for group, c, a in arts[k:k + n]:
            if not sections or sections[-1]["heading"] != c["label"].upper() or sections[-1]["_g"] != group:
                label = None
                if group and group not in seen_group:
                    label = group + (" (lanjutan)" if any(g == group for g, *_ in arts[:k]) else "")
                    seen_group.add(group)
                sections.append({"_g": group, "group": label, "heading": c["label"].upper(), "articles": []})
            sections[-1]["articles"].append(
                {"title": a["title"], "bullets": _bullets(a), "date": a["published_at"].astimezone(WIB).date().isoformat(),
                 "sentiment": _sent(a), "source": f"{a['outlet']} ({b.host(b.direct_url(a))})" if b.direct_url(a) else a["outlet"],
                 "author": None, "editor": None, "category": c["label"], "url": a["url"]})
        for s in sections:
            s.pop("_g")
        first = sections[0]["articles"][0]["category"] if sections else "-"
        pages.append({"type": "berita_kunci",
                      "header": _header("BERITA KUNCI" if not pages else "BERITA KUNCI (LANJUTAN)", f"Berita kunci: {first}", "document"),
                      "category_label": "Kategori Berita" if ctx["kind"] == "mbg" else "Kategori", "sections": sections,
                      "footnote": "Ringkasan disusun dari judul dan cuplikan berita; tautan lengkap di halaman Sumber.",
                      "intro": None})
    return pages


def _day_counts(rows: list[dict], days: list[date]) -> list[dict]:
    return b.daily(rows, days)


def _day_label(ctx: dict, d: date) -> str:
    return f"{b.short(d)} (pagi)" if d == ctx["day"] else b.short(d)


def _linimasa(ctx: dict) -> dict:
    days = ctx["days"]
    every = [a for a in ctx["every"] if a["published_at"].astimezone(WIB).date() >= days[0]]
    per_day = _day_counts(every, days)
    y_max, y_step = _nice(max((c["n"] for c in per_day), default=1), 6)
    by_day = b.by(every, lambda a: a["published_at"].astimezone(WIB).date())
    triggers = []
    for d in days:
        rs = by_day.get(d, [])
        if not rs:
            continue
        big = Counter(a["cluster"]["key"] for a in rs).most_common(1)[0][0]
        a = b.top_articles([x for x in rs if x["cluster"]["key"] == big], 1)[0]
        triggers.append({"date": b.short(d), "text": a["title"], "tag": a["cluster"].get("short") or re.split(r" [&(,]", a["cluster"]["name"])[0]})
    peak = max(zip(days, per_day), key=lambda x: x[1]["n"])[0] if every else ctx["day"]
    return {"type": "linimasa_7hari",
            "header": _header("LINIMASA 7 HARI", f"Pemberitaan memuncak {b.short(peak)}", "clock"),
            "intro": "Jumlah berita per hari (batang) dan Score Narasi Positif harian (garis).",
            "chart": {"line_label": "Score Narasi Positif harian", "y_max": y_max, "y_step": y_step, "legend": LEGEND3,
                      "days": [{"label": _day_label(ctx, d), "pos": c["pos"], "neu": c["neu"], "neg": c["neg"],
                                "score": b.score(c) or 0} for d, c in zip(days, per_day)]},
            "triggers_title": "PERISTIWA PEMICU", "triggers": triggers[-8:],
            "note": f"Catatan: hari terakhir ({b.short(ctx['day'])}) hanya sampai {ctx['end'].astimezone(WIB):%H.%M} WIB; "
                    "pemicu = judul teratas dari klaster terbesar hari itu.",
            "footnote": f"Sumber: berita daring {b.span(days[0], ctx['day'])} {ctx['day'].year}, hari dalam WIB."}


def _per_klaster(ctx: dict) -> dict:
    days = ctx["days"]
    every = [a for a in ctx["every"] if a["published_at"].astimezone(WIB).date() >= days[0]]
    g = b.by(every, lambda a: a["cluster"]["key"])
    cols = 3 if ctx["kind"] == "media" else 2
    panels = []
    for c in _named(ctx)[:12 if cols == 3 else 10]:
        rs = g.get(c["key"], [])
        series = _day_counts(rs, days)
        peak = max(range(len(days)), key=lambda k: series[k]["n"])
        top = b.top_articles([a for a in rs if a["published_at"].astimezone(WIB).date() == days[peak]], 1)
        panels.append({"label": c["label"], "score_7d": b.score(b.counts(rs)) or 0,
                       "y_max": _nice(max(s["n"] for s in series), 4)[0],
                       "series": [{"pos": s["pos"], "neu": s["neu"], "neg": s["neg"]} for s in series],
                       "annotations": [{"index": peak, "text": b.clip(top[0]["title"], 48)}] if top else []})
    return {"type": "linimasa_per_klaster",
            "header": _header("LINIMASA PER " + ctx["cfg"]["word"].upper(), "Pemicu tiap klaster per hari", "clock"),
            "intro": "Jumlah berita harian per klaster: hijau positif, abu netral, merah negatif; label = judul di hari puncak.",
            "columns": cols, "x_labels": [str(d.day) for d in days], "score_label": "Score Narasi Positif 7 hari",
            "panels": panels,
            "footnote": f"Sumber: berita daring {b.span(days[0], ctx['day'])} {ctx['day'].year}. Skala sumbu Y berbeda per panel."}


def _konteks(ctx: dict) -> dict:
    end = ctx["end"]
    weeks = []
    for k in range(4, 0, -1):
        lo, hi = end - timedelta(days=7.5 * k), end - timedelta(days=7.5 * (k - 1))
        rs = [a for a in ctx["every"] if lo < a["published_at"] <= hi]
        weeks.append((b.span(lo.astimezone(WIB).date(), (hi - timedelta(seconds=1)).astimezone(WIB).date()), rs))
    top = [k for k, _ in Counter(a["cluster"]["key"] for a in ctx["every"]).most_common(5)]
    names = {a["cluster"]["key"]: a["cluster"] for a in ctx["every"]}
    cats = [{"key": k, "label": names[k]["name"], "color": SHARE_COLORS[n]} for n, k in enumerate(top)]
    cats.append({"key": "lain", "label": "Lainnya", "color": "neu"})
    first = min((a["published_at"] for a in ctx["every"]), default=end).astimezone(WIB).date()
    triggers = []
    for label, rs in weeks:
        a = b.top_articles(rs, 1)
        if a:
            triggers.append({"date": label, "text": a[0]["title"], "tag": None})
    return {"type": "konteks_30hari",
            "header": _header("KONTEKS 30 HARI", "Arah Score Narasi Positif empat pekan terakhir", "clock"),
            "intro": f"Empat periode tujuh setengah hari ke belakang dari {b.as_of_label(end)}. Data tersedia sejak {b.short(first)}.",
            "line_chart": {"title": "Score Narasi Positif per minggu", "y_min": -100, "y_max": 100, "y_step": 50,
                           "points": [{"label": label, "score": b.score(b.counts(rs)) or 0} for label, rs in weeks]},
            "share_chart": {"title": "Porsi sub-klaster per minggu", "categories": cats,
                            "rows": [{"label": label, "shares": {**{k: b.pct(sum(a["cluster"]["key"] == k for a in rs), len(rs)) for k in top},
                                                                 "lain": b.pct(sum(a["cluster"]["key"] not in top for a in rs), len(rs))}}
                                     for label, rs in weeks]},
            "triggers_title": "PEMICU PER MINGGU", "triggers": triggers,
            "note": "Bacaan: minggu tanpa berita bernilai 0; pemicu = judul teratas tiap periode.",
            "footnote": f"Sumber: berita daring MBG sejak {b.short(first)} {first.year} (data yang tersedia di pipeline, "
                        f"bukan selalu 30 hari penuh)."}


def _ring(n: int, k: int, rx: float, ry: float, cx=297.6, cy=410.0, phase=-math.pi / 2) -> tuple[float, float]:
    t = phase + 2 * math.pi * k / max(n, 1)
    return round((cx + rx * math.cos(t)) / 595.3, 3), round((cy + ry * math.sin(t)) / 841.9, 3)


def _peta_tokoh(ctx: dict) -> dict:
    kind = ctx["kind"]
    named = _named(ctx)[:8]
    tokoh = ctx["tokoh"][:11]
    nodes, edges = [], []
    hub = tokoh[0] if tokoh else None
    for k, c in enumerate(named):
        x, y = _ring(len(named), k, 130, 150, phase=-math.pi / 2 + math.pi / max(len(named), 1))
        nodes.append({"id": f"k-{c['key']}", "kind": "klaster", "name": c["label"], "label": c["label"], "sublabel": None,
                      "count": None, "value": len(c["rows"]) if kind == "media" else c["score"], "score": c["score"],
                      "initials": None, "x": x, "y": y, "hub": False})
    outer = tokoh[1:]
    for k, t in enumerate([hub] + outer if hub else []):
        x, y = (0.5, 0.487) if t is hub else _ring(len(outer), k - 1, 245, 285)
        nodes.append({"id": t["slug"], "kind": "tokoh", "name": t["name"], "label": t["name"], "sublabel": None,
                      "count": len(t["rows"]) if kind == "media" else None, "value": None, "score": t["score"],
                      "initials": None, "x": x, "y": y, "hub": t is hub})
        per = b.by(t["rows"], lambda a: a["cluster"]["key"])
        top = sorted(((key, rs) for key, rs in per.items() if key in {c["key"] for c in named}), key=lambda x: -len(x[1]))[:3]
        for key, rs in top:
            s = b.score(b.counts(rs)) or 0
            edges.append({"source": t["slug"], "target": f"k-{key}", "weight": min(5, 1 + len(rs) // 3),
                          "tone": "pos" if s > 20 else "neg" if s < -10 else "neu"})
    return {"type": "peta_tokoh",
            "header": _header("PETA TOKOH" + (" DAN LEMBAGA" if kind == "mbg" else ""),
                              f"{hub['name']} paling sering disebut" if hub else "Peta tokoh", "users"),
            "intro": "Garis menghubungkan tokoh dengan klaster tempat ia paling sering disebut; warna = Score Narasi Positif.",
            "network": {"cluster_value": "count" if kind == "media" else "score", "nodes": nodes, "edges": edges},
            "footnote": _src(ctx, "; tokoh = nama pejabat terdaftar yang muncul di judul atau cuplikan")}


def _tokoh_rincian(ctx: dict) -> dict:
    cards = [{"name": t["name"], "role": t["role"], "score": t["score"],
              "count": len(t["rows"]) if ctx["kind"] == "media" else None,
              "note": b.top_articles(t["rows"], 1)[0]["title"], "kind": "tokoh", "initials": None}
             for t in ctx["tokoh"][:18]]
    if ctx["kind"] == "mbg":
        inst = b.mentions(ctx["rows"], ctx["institutions"])
        for abbr, rs in sorted(inst.items(), key=lambda x: -len(x[1]))[:max(0, 19 - len(cards))]:
            s = _stat(rs)
            cards.append({"name": abbr, "role": "lembaga", "score": s["score"], "count": None,
                          "note": b.top_articles(rs, 1)[0]["title"], "kind": "lembaga", "initials": abbr.upper()[:8]})
    return {"type": "tokoh_rincian",
            "header": _header("PETA TOKOH" + (" DAN LEMBAGA" if ctx["kind"] == "mbg" else "") + " (RINCIAN)",
                              "Score Narasi Positif berita yang menyebut tiap tokoh", "users"),
            "cards": cards,
            "footnote": "Angka besar = Score Narasi Positif berita yang menyebut tokoh; catatan = judul teratas.", "intro": None}


def _outlets(ctx: dict) -> list[dict]:
    g = b.by(ctx["rows"], lambda a: a["outlet"])
    out = [{**_stat(rs), "name": o, "n": len(rs)} for o, rs in g.items()]
    return sorted(out, key=lambda o: (-o["n"], o["name"]))


def _peta_kanal(ctx: dict) -> dict:
    pts = [o for o in _outlets(ctx) if o["counts"]["labelled"]][:45]
    xs = [o["n"] for o in pts] or [1]
    x_min, x_max = max(1, min(xs) * 0.8), max(xs) * 1.25
    ticks = [t for t in (1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000) if x_min <= t <= x_max]
    med = sorted(xs)[len(xs) // 2]
    big = [o for o in pts if o["n"] >= med]
    pos = sorted(big, key=lambda o: -o["score"])[:4]
    neg = sorted(big, key=lambda o: o["score"])[:3]
    word = ("pro", "kontra") if ctx["kind"] == "mbg" else ("positif", "kritis")
    return {"type": "peta_kanal_media",
            "header": _header("PETA KANAL MEDIA", f"{pos[0]['name']} mendorong narasi positif" if pos else "Peta kanal media", "globe-chat"),
            "intro": "Posisi logo: ke kanan = makin banyak memberitakan, ke atas = makin positif.",
            "scatter": {"x_label": f"Jumlah berita ({ctx['period']}, skala log)",
                        "y_label": "Score Narasi Positif (positif − negatif, %)", "x_scale": "log",
                        "x_min": round(x_min, 1), "x_max": round(x_max, 1), "x_ticks": ticks or [round(x_min)],
                        "y_min": -110, "y_max": 110, "y_ticks": [-100, -50, 0, 50, 100], "median_x": med,
                        "quadrants": {"tl": f"Volume kecil · cenderung {word[0]}", "tr": f"Volume besar · cenderung {word[0]}",
                                      "bl": f"Volume kecil · cenderung {word[1]}", "br": f"Volume besar · cenderung {word[1]}"},
                        "points": [{"name": o["name"], "berita": o["n"], "score": o["score"]} for o in pts]},
            "callouts": [{"tone": "pos", "title": "Penguat narasi positif",
                          "text": ", ".join(f"{o['name']} ({b.signed(o['score'])})" for o in pos) or "-"},
                         {"tone": "neg", "title": "Perlu pendekatan khusus",
                          "text": ", ".join(f"{o['name']} ({b.signed(o['score'])})" for o in neg) or "-"}],
            "footnote": _src(ctx, f"; media dengan berita berlabel, garis putus = median ({med} berita)")}


def _kanal_rincian(ctx: dict) -> dict:
    outs = _outlets(ctx)
    top = outs[:18 if ctx["kind"] == "media" else 16]
    x_max, x_step = _nice(max((o["n"] for o in top), default=1), 4)
    jenis = []
    for key, label, sub in JENIS:
        rs = [a for a in ctx["rows"] if b.media_type(a) == key]
        if rs:
            s = _stat(rs)
            jenis.append({"label": label, "sublabel": sub, **s["shares"], "score": s["score"]})
    gov = sum(b.media_type(a) == "pemerintah" for a in ctx["rows"])
    neg = sorted([o for o in top if o["counts"]["neg"]], key=lambda o: -o["counts"]["neg"])[:3]
    table = []
    for o in outs[:10]:
        per = b.by(o["rows"], lambda a: a["cluster"]["name"])
        most = sorted(per.items(), key=lambda x: -len(x[1]))[:2]
        worst = max(per.items(), key=lambda x: sum(a["sentiment"] == "negatif" for a in x[1]))
        nneg = sum(a["sentiment"] == "negatif" for a in worst[1])
        table.append({"media": o["name"], "score": o["score"],
                      "klaster_terbanyak": ", ".join(f"{k} ({round(100 * len(v) / o['n'])}%)" for k, v in most),
                      "paling_negatif": f"{worst[0]} ({nneg} berita negatif)" if nneg else "Tidak ada berita negatif"})
    return {"type": "kanal_media_rincian",
            "header": _header("PETA KANAL MEDIA (RINCIAN)", "Score Narasi Positif per media dan jenis media", "globe-chat"),
            "bars": {"title": f"{len(top)} MEDIA DENGAN BERITA TERBANYAK", "x_max": x_max, "x_step": x_step, "legend": LEGEND3,
                     "rows": [{"name": o["name"], **{k: o["counts"][k] for k in ("pos", "neu", "neg")}, "score": o["score"]}
                              for o in top]},
            "jenis": {"title": "SCORE NARASI POSITIF MENURUT JENIS MEDIA", "rows": jenis,
                      "note": f"Situs pemerintah (.go.id) memuat {gov} berita dalam periode ini."},
            "perhatian": {"title": "YANG PERLU DIPERHATIKAN",
                          "bullets": [f"{o['name']}: {o['counts']['neg']} berita negatif dari {o['n']} (skor {b.signed(o['score'])})."
                                      for o in neg] or ["Tidak ada media dengan berita negatif."]},
            "table": {"title": "ISU YANG PALING SERING DIANGKAT MEDIA UTAMA",
                      "columns": ["Media", "Score Narasi Positif", f"{ctx['cfg']['word']} terbanyak", "Paling negatif"],
                      "rows": table},
            "footnote": _src(ctx), "intro": None}


def _medsos(ctx: dict) -> dict:
    posts = sorted(ctx["posts"], key=lambda p: -p["likes"])
    days = b.day_range(ctx["day"], min(7, ctx["cfg"]["days"]))
    per = b.by(ctx["posts_7d"], lambda p: p["published_at"].astimezone(WIB).date())
    peak = max(days, key=lambda d: len(per.get(d, [])))
    bars = [{"label": b.short(d), "value": len(per.get(d, [])), "value_label": b.fmt(len(per.get(d, [])), 0),
             "highlight": d == peak} for d in days]
    platforms = Counter(p["platform"] for p in posts)
    meta = ctx["meta"]
    themes = [{"tag": meta.get(p["issue_key"], {}).get("short") or p["platform"].capitalize(), "text": b.clip(p["text"], 150),
               "metric": f"{b.fmt(p['likes'], 0)} suka", "sentiment": "Belum terukur"} for p in posts[:6]]
    return {"type": "percakapan_medsos",
            "header": _header("PERCAKAPAN MEDIA SOSIAL", f"{b.fmt(len(posts), 0)} unggahan publik, puncak {b.short(peak)}", "globe-chat"),
            "lede": f"{b.fmt(len(posts), 0)} unggahan publik {ctx['period']} dari "
                    + ", ".join(f"{k} ({v})" for k, v in platforms.most_common()) + f". Nada unggahan: {b.PENDING.lower()}.",
            "charts": [{"kind": "volume_harian", "title": "Volume unggahan per hari", "bars": bars, "stack": None}],
            "legend": LEGEND3,
            "side": {"title": "INTERAKSI TERTINGGI",
                     "bullets": [f"{p['author_handle'] or p['platform']}: {b.fmt(p['likes'], 0)} suka, {b.fmt(p['views'], 0)} tayangan."
                                 for p in posts[:4]] or ["Belum ada unggahan terpetakan."]},
            "themes": {"title": "UNGGAHAN DENGAN SUKA TERBANYAK", "items": themes},
            "notes": {"title": "CATATAN UNTUK BAKOM" + (" DAN BGN" if ctx["kind"] == "mbg" else ""),
                      "bullets": ([(f"Unggahan dengan suka terbanyak: {meta.get(posts[0]['issue_key'], {}).get('short') or posts[0]['platform']}"
                                    f" ({b.fmt(posts[0]['likes'], 0)} suka, {b.fmt(posts[0]['views'], 0)} tayangan).")] if posts else [])
                                 + [f"Sentimen dan pro/kontra unggahan: {b.PENDING.lower()}; angka di halaman ini hanya volume dan interaksi."]},
            "footnote": "Sumber: unggahan publik (Apify: TikTok, Instagram, X, Threads, YouTube) yang terpetakan ke isu.",
            "intro": None}


def _pangsa(ctx: dict, title: str) -> dict:
    m = b.mentions(ctx["rows"], ctx["institutions"])
    total = sum(len(rs) for rs in m.values())
    rows = []
    for abbr, rs in sorted(m.items(), key=lambda x: -len(x[1]))[:15]:
        s = _stat(rs)
        rows.append({"label": abbr, "pct": b.pct(len(rs), total), "score": s["score"],
                     **{k: s["counts"][k] for k in ("pos", "neu", "neg")}})
    x_max, x_step = _nice(max((r["pos"] + r["neu"] + r["neg"] for r in rows), default=1), 4)
    return {"title": title, "caption": "Persen sebutan · Score Narasi Positif", "x_max": x_max, "x_step": x_step,
            "rows": rows,
            "bullets": [f"{r['label']} ({b.fmt(r['pct'])}%, {b.signed(r['score'])})" for r in rows[:3]]
            + ([f"Bakom disebut {b.fmt(next(r['pct'] for r in rows if r['label'] == 'Bakom'))}% dari sebutan lembaga."]
               if any(r["label"] == "Bakom" for r in rows) else [])}


USULAN = {"title": "USULAN ANALISIS BERIKUTNYA",
          "items": [{"title": "Sentimen media sosial", "text": "Melabel nada unggahan dan komentar agar pro/kontra medsos terukur."},
                    {"title": "Peta jurnalis", "text": "Memetakan penulis yang paling sering menulis tiap klaster."},
                    {"title": "Daya tahan narasi", "text": "Mengukur berapa hari narasi kritis bertahan setelah respons resmi."},
                    {"title": "Respons resmi", "text": "Membandingkan waktu rilis K/L dengan puncak pemberitaan."}]}


def _tambahan(ctx: dict) -> dict:
    def frame(sentiment: str, other: str) -> dict:
        mine = [a for a in ctx["rows"] if a["sentiment"] == sentiment]
        lawan = [a for a in ctx["rows"] if a["sentiment"] == other]
        words = Counter(w for a in mine for w in set(re.findall(r"[a-z][a-z-]{3,}", a["title"].lower())) if w not in b.STOPWORDS)
        rows = [{"word": w, "pct": b.pct(n, len(mine)),
                 "pct_lawan": b.pct(sum(w in a["title"].lower() for a in lawan), len(lawan))} for w, n in words.most_common(12)]
        x_max = _nice(max((r["pct"] for r in rows), default=1), 4)[0]
        return {"title": f"Judul berita {sentiment}", "x_max": x_max, "x_ticks": list(range(0, x_max + 1, max(1, x_max // 4))),
                "rows": rows}
    return {"type": "analisis_tambahan",
            "header": _header("ANALISIS TAMBAHAN", "Kata pembingkai judul dan pangsa suara lembaga", "search"),
            "kata_pembingkai": {"title": "1 · KATA PEMBINGKAI JUDUL",
                                "caption": "Persen judul yang memuat kata tersebut (batang tipis = persen di judul bernada sebaliknya)",
                                "positif": frame("positif", "negatif"), "negatif": frame("negatif", "positif"),
                                "note": "Kata dihitung sekali per judul; kata umum dan angka tidak dihitung."},
            "pangsa_suara": _pangsa(ctx, "2 · PANGSA SUARA KEMENTERIAN/LEMBAGA"), "usulan": USULAN,
            "footnote": _src(ctx, "; lembaga = singkatan atau nama resmi di judul/cuplikan"), "intro": None}


def _sebaran(ctx: dict) -> dict:
    key = "mbg-keracunan-keamanan-pangan"
    rs = [a for a in ctx["every"] if a["cluster"]["key"] == key]
    prov = sorted(b.provinces(rs).items(), key=lambda x: -len(x[1]))[:15]
    rows = [{"label": p, **{k: b.counts(v)[k] for k in ("pos", "neu", "neg")}} for p, v in prov]
    x_max, _ = _nice(max((len(v) for _, v in prov), default=1), 5)
    cases = []
    for p, v in prov[:8]:
        a = b.top_articles(v, 1)[0]
        ds = sorted(x["published_at"].astimezone(WIB).date() for x in v)
        cases.append({"provinsi": p, "kasus": a["title"], "pekan": b.span(ds[0], ds[-1]),
                      "sumber": ", ".join(sorted({x["outlet"] for x in v if x["outlet"]})[:3])})
    return {"type": "sebaran_daerah",
            "header": _header("ANALISIS TAMBAHAN · SEBARAN DAERAH",
                              f"Berita keracunan terbanyak di {prov[0][0]}" if prov else "Sebaran daerah berita keracunan", "search"),
            "chart": {"title": "1 · SEBARAN BERITA KERACUNAN & KEAMANAN PANGAN PER PROVINSI", "x_label": "Jumlah berita (30 hari)",
                      "x_max": x_max, "x_ticks": list(range(0, x_max + 1, max(1, x_max // 5))), "legend": LEGEND3, "rows": rows},
            "bullets": [f"{p}: {len(v)} berita, {b.counts(v)['neg']} negatif." for p, v in prov[:4]] or ["Belum ada berita keracunan yang menyebut provinsi."],
            "cases": {"title": "KASUS YANG DIBERITAKAN · judul teratas per provinsi",
                      "columns": ["Provinsi", "Lokasi dan skala kasus", "Pekan berita", "Sumber"], "rows": cases},
            "note": "Arti bagi komunikasi: provinsi dengan berita negatif terbanyak perlu juru bicara daerah (Dinkes, Satgas MBG).",
            "footnote": "Sumber: berita daring MBG yang tersedia di pipeline (hingga 30 hari); provinsi dari nama provinsi/ibu kota di judul atau cuplikan.",
            "intro": None}


def _pangsa_page(ctx: dict) -> dict:
    return {"type": "pangsa_suara",
            "header": _header("ANALISIS TAMBAHAN · PANGSA SUARA", "Lembaga yang paling sering disebut dalam berita MBG", "search"),
            "pangsa_suara": _pangsa(ctx, "2 · PANGSA SUARA KEMENTERIAN/LEMBAGA DALAM BERITA MBG"),
            "note": "Arti bagi komunikasi: lembaga dengan skor negatif perlu dilibatkan dalam klarifikasi bersama BGN.",
            "usulan": USULAN, "footnote": _src(ctx), "intro": None}


def _priority(c: dict) -> str:
    return "Prioritas Tinggi" if c["score"] < -10 else "Prioritas Sedang" if c["porsi"] >= 10 else "Prioritas Rendah"


def _rekomendasi(ctx: dict) -> list[dict]:
    order = {"Prioritas Tinggi": 0, "Prioritas Sedang": 1, "Prioritas Rendah": 2}
    named = sorted(_named(ctx)[:7], key=lambda c: (order[_priority(c)], -c["porsi"]))
    cards = [{"cluster": c["label"], "priority": _priority(c),
              "tujuan": f"Menekan porsi berita negatif ({b.fmt(c['shares']['neg'])}%) pada {c['label']}.",
              "pesan_kunci": f"Sampaikan data resmi {', '.join(c['kl'])} tentang {c['label']}.",
              "kanal": ", ".join(c["outlets"]) or "-", "juru_bicara": "; ".join(c["kl"]),
              "waktu": "≤ 24 jam" if _priority(c) == "Prioritas Tinggi" else "≤ 72 jam",
              "kpi": f"Score Narasi Positif {c['label']} naik dari {b.signed(c['score'])} pada edisi berikutnya."} for c in named]
    word = ctx["cfg"]["cluster_word"]
    return [{"type": "rekomendasi",
             "header": _header("REKOMENDASI KOMUNIKASI BAKOM", f"Rekomendasi per {word}" + ("" if k == 0 else " (lanjutan)"), "flag"),
             "intro": "Versi lengkap dari kotak Arahan di halaman Ringkasan Eksekutif." if k == 0 else None,
             "cards": cards[k:k + 4],
             "footnote": "Rekomendasi ini bahan pertimbangan pimpinan; dasar data: sentimen dan porsi berita edisi ini."}
            for k in range(0, max(len(cards), 1), 4)]


def _sumber_tautan(ctx: dict, pages: list[dict]) -> list[dict]:
    """Numbered links of the berita kunci, 24 per page; Google News redirect links are named, not printed."""
    items, group = [], None
    for p in pages:
        if p["type"] == "berita_kunci":
            for s in p["sections"]:
                group = (s["group"] or "")[:2] or group
                for a in s["articles"]:
                    gnews = "news.google.com" in b.host(a["url"])
                    items.append({"no": len(items) + 1, "category": ("INT · " if group == "2." else "") + a["category"],
                                  "title": a["title"], "url": None if gnews else a["url"],
                                  "url_note": "tautan berita (via Google News)" if gnews else None if a["url"] else "tautan tidak tersedia"})
    return [{"type": "sumber_tautan",
             "header": _header("SUMBER DAN TAUTAN" + (" (LANJUTAN)" if k else ""),
                               f"{len(items)} berita kunci yang diringkas dalam laporan", "share"),
             "items": items[k:k + 24], "footnote": f"Seluruh berita diakses {b.as_of_label(ctx['end'])}.", "intro": None}
            for k in range(0, max(len(items), 1), 24)]


def _sumber_kredit(ctx: dict, pages: list[dict]) -> dict:
    names = [n["name"] for p in pages if p["type"] == "peta_tokoh" for n in p["network"]["nodes"] if n["kind"] == "tokoh"]
    names += [c["name"] for p in pages if p["type"] == "tokoh_rincian" for c in p["cards"]]
    photos = [{"name": c["name"], "file": c["file"], "license": c["license"], "author": c["author"], "url": c["source"]}
              for c in assets.tokoh_credits(names)]
    logos = [c["name"] for c in assets.media_credits([o["name"] for o in _outlets(ctx)])]
    return {"type": "sumber_kredit", "header": _header("SUMBER DAN TAUTAN (LANJUTAN)", "Kredit foto, logo, dan data yang dipakai", "share"),
            "photos": {"title": "FOTO TOKOH · WIKIMEDIA COMMONS", "items": photos},
            "logos": {"title": "LOGO MEDIA", "text": "Ikon/favicon diambil dari situs resmi masing-masing media"
                      + (f"; logo dari Wikimedia Commons: {', '.join(logos)}." if logos else ".")},
            "data": {"title": "DATA DAN IKON" if ctx["kind"] == "media" else "DATA DAN CATATAN",
                     "text": f"Berita daring {ctx['period']} dihimpun pipeline Bakom COMINT (RSS, Google News, GDELT); sentimen "
                             f"dari pelabel Jev; unggahan media sosial lewat Apify. Ikon seksi: ikon garis Bakom COMINT."},
            "footnote": None, "intro": None}

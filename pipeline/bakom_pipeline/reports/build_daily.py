"""Daily Brief data from the DB, in the shape of tests/fixtures/reports/daily_20okt.json (docs/reports/daily-page-types.md).

Window: edition D = D-1 07:00 -> D 07:00 WIB for news (score.py), 48 h for social posts. Every number is counted
here (build_common); the sentences are deterministic facts that writer.py may rewrite. Blocks with no data source
(comment clusters, deepcontext, counter-narratives, social sentiment) are null or carry PENDING.
"""
import base64
import tempfile
from datetime import date, timedelta
from pathlib import Path

import psycopg

from ..config import WIB
from . import build_common as b
from . import screenshots, writer

ORG = {"org": "BADAN KOMUNIKASI PEMERINTAH RI", "unit": "Kedeputian I — Monitoring & Narasi"}
SHOTS_PER_ISSUE = 3
LEVEL_CODE = {"Waspada": "L1", "Siaga": "L2", "Krisis": "L3"}
WHEN = {"tinggi": "≤ 24 jam", "sedang": "≤ 48 jam", "rendah": "pantau 72 jam"}


def build(con: psycopg.Connection, day: str | date) -> dict:
    day = b.as_day(day)
    end = b.as_of(con, day)
    start, social_start = end - timedelta(hours=24), end - timedelta(hours=48)
    meta = b.issues(con)
    rows48 = [a for a in b.articles(con, social_start, end) if a["issue_key"] in meta]
    rows = [a for a in rows48 if a["published_at"] > start]
    posts = b.social(con, social_start, end)
    snaps = [s for s in b.snapshots(con, day) if s["key"] in meta]
    by_issue, by_48 = b.by(rows, lambda a: a["issue_key"]), b.by(rows48, lambda a: a["issue_key"])
    posts_by = b.by(posts, lambda p: p["issue_key"])
    iss = [{**_issue(s, meta[s["key"]], by_issue.get(s["key"], []), posts_by.get(s["key"], [])),
            "rows_48": by_48.get(s["key"], [])} for s in snaps]
    ctx = {"day": day, "end": end, "rows": rows, "posts": posts, "iss": iss, "meta": meta,
           "period": f"{b.short(start.astimezone(WIB).date())} {start.astimezone(WIB):%H.%M} – "
                     f"{b.short(day)} {end.astimezone(WIB):%H.%M} WIB"}
    agenda = _agenda_issues(iss)
    pages = [_ringkasan(ctx), _media_monitoring(ctx), _klaster_topik(ctx), *_potensi(ctx), _program(ctx)]
    for group, it in agenda:
        pages += _agenda(ctx, group, it)
    pages += [_usulan(ctx), *_arahan(ctx), _sumber(ctx)]
    data = {"kind": "daily", "date": day.isoformat(), "date_label": b.date_label(day),
            "data_as_of": b.as_of_label(end), "classification": "DOKUMEN INTERNAL", "title": "Daily Brief",
            "cover": {**ORG, "lede": _lede(ctx),
                      "period_note": f"Periode data: {ctx['period']} (berita); media sosial 48 jam. Waktu dalam WIB."},
            "pages": pages, "_sumber": b.sources([(i["label"], i["rows"], i["posts"]) for i in iss[:12]])}
    return writer.write(data)


def build_daily(con: psycopg.Connection, day: str) -> dict:
    """Entry point used by `python -m bakom_pipeline report --kind daily`."""
    return build(con, day)


# ---------------------------------------------------------------------------- per issue

def _issue(s: dict, m: dict, rows: list[dict], posts: list[dict]) -> dict:
    c = b.counts(rows)
    prev = s["vm_prev"]
    trend = ("Baru dipantau" if prev is None else f"Naik dari {b.fmt(prev)}" if s["vm"] > prev
             else f"Turun dari {b.fmt(prev)}" if s["vm"] < prev else "Stabil")
    outlets = b.by(rows, lambda a: a["outlet"])
    return {**s, "label": m["name"], "short": m["short"], "kind": m["kind"], "kl": list(m["responsible_kl"] or []),
            "rows": rows, "posts": sorted(posts, key=lambda p: -p["likes"]), "counts": c, "score": b.score(c),
            "shares": b.shares(c), "sentiment": b.sentiment_label(c), "trend": trend,
            "top_outlets": sorted(outlets, key=lambda o: -len(outlets[o]))[:3]}


def _agenda_issues(iss: list[dict]) -> list[tuple[str, dict]]:
    """One PRIORITAS issue (highest VM where pro >= kontra) and the two highest-VM TANTANGAN issues (kontra > pro)."""
    pri = next((i for i in iss if i["pro"] is not None and i["pro"] >= (i["kontra"] or 0)), None)
    tan = [i for i in iss if i is not pri and i["kontra"] is not None and i["kontra"] > (i["pro"] or 0)][:2]
    return ([("PRIORITAS", pri)] if pri else []) + [("TANTANGAN", i) for i in tan]


def _neg_pct(i: dict) -> str:
    return f"{b.fmt(i['shares']['neg'])}%"


def _issue_line(i: dict, n: int = 190) -> str:
    """Factual one-liner for an issue card: the top headline, then the counts, within n characters."""
    c = i["counts"]
    s = f"{b.fmt(len(i['rows']), 0)} berita"
    if c["labelled"]:
        s += f", {_neg_pct(i)} negatif"
    if i["kontra"] is not None:
        s += f", kontra {b.fmt(i['kontra'])}%"
    top = b.top_articles(i["rows"], 1)
    if not top:
        return s + "."
    return f"{s}. {top[0]['outlet']}: “{b.clip(top[0]['title'], n - len(s) - len(top[0]['outlet'] or '') - 6)}”"


def _gauge_issue(i: dict, text: str) -> dict:
    return {"key": i["key"], "label": i["label"], "vm": i["vm"], "tier": i["tier"], "level": i["level"], "text": text}


def _owners(i: dict) -> list[str]:
    return i["kl"] or ["Bakom"]


def _header(eyebrow: str, title: str, icon: str) -> dict:
    return {"eyebrow": eyebrow, "title": title, "icon": icon}


def _src(ctx: dict, extra: str = "") -> str:
    return f"Sumber: berita daring {ctx['period']}{extra}. Viral Meter dan sentimen dihitung pipeline Bakom COMINT."


# ---------------------------------------------------------------------------- pages

def _lede(ctx: dict) -> str:
    top = ctx["iss"][:3]
    if not top:
        return f"Belum ada isu dengan Viral Meter untuk edisi {b.short(ctx['day'])}: {b.PENDING.lower()}."
    names = ", ".join(f"{i['label']} ({b.fmt(i['vm'])})" for i in top)
    return (f"{b.fmt(len(ctx['rows']), 0)} berita daring tentang isu pemerintah dalam 24 jam. "
            f"Viral Meter tertinggi: {names}.")


def _ringkasan(ctx: dict) -> dict:
    iss, rows = ctx["iss"], ctx["rows"]
    c = b.counts(rows)
    sh = b.shares(c)
    temuan = []
    if iss:
        temuan.append({"label": "Viral Meter tertinggi",
                       "text": "; ".join(f"{i['label']} {b.fmt(i['vm'])}" for i in iss[:3]) + "."})
        moved = [i for i in iss if i["vm_prev"] is not None]
        if moved:
            up = max(moved, key=lambda i: i["vm"] - i["vm_prev"])
            temuan.append({"label": "Perubahan vs edisi lalu",
                           "text": f"{up['label']} bergerak dari {b.fmt(up['vm_prev'])} ke {b.fmt(up['vm'])}."})
        crit = [i for i in iss if i["kontra"] is not None]
        if crit:
            k = max(crit, key=lambda i: i["kontra"])
            temuan.append({"label": "Porsi kontra tertinggi",
                           "text": f"{k['label']}: {b.fmt(k['kontra'])}% berita kontra pemerintah."})
    temuan.append({"label": "Sentimen berita",
                   "text": f"{b.fmt(sh['pos'])}% positif, {b.fmt(sh['neu'])}% netral, {b.fmt(sh['neg'])}% negatif "
                           f"dari {b.fmt(c['labelled'], 0)} berita berlabel."})
    p = ctx["posts"]
    temuan.append({"label": "Media sosial",
                   "text": f"{b.fmt(len(p), 0)} unggahan publik 48 jam; nada unggahan: {b.PENDING.lower()}."})
    items = [{"when": f"{b.DAYS[ctx['day'].weekday()]} {b.short(ctx['day'])}, {WHEN[i['tier']]}",
              "text": f"{i['label']}: {_issue_line(i, 180 - len(i['label']))}", "owners": _owners(i)} for i in iss[:5]]
    title = f"{iss[0]['label']} memuncaki Viral Meter" if iss else "Ringkasan edisi"
    return {"type": "ringkasan", "header": _header("RINGKASAN EKSEKUTIF", title, "bulb"),
            "summary": f"Intinya: {_lede(ctx)}", "temuan_kunci": temuan[:5],
            "arahan": {"title": "ARAHAN TINDAKAN BAKOM · 24–72 JAM", "note": "rincian per isu di halaman Arahan",
                       "items": items},
            "footnote": _src(ctx)}


def _donut(items: list[tuple[str, str, int]], total: int) -> list[dict]:
    """Top 9 issues by count + 'lain', percent of total."""
    items = sorted(items, key=lambda x: -x[2])
    out = [{"key": k, "label": label, "pct": b.pct(n, total)} for k, label, n in items[:9]]
    rest = sum(n for *_, n in items[9:])
    return out + ([{"key": "lain", "label": "Isu lain", "pct": b.pct(rest, total)}] if rest else [])


def _media_monitoring(ctx: dict) -> dict:
    iss = ctx["iss"]
    online_total = sum(len(i["rows"]) for i in iss)
    social_total = sum(len(i["posts"]) for i in iss)
    online = _donut([(i["key"], i["short"], len(i["rows"])) for i in iss], online_total)
    sosial = _donut([(i["key"], i["short"], len(i["posts"])) for i in iss], social_total)
    by_key = {i["key"]: i for i in iss}

    def bars(donut: list[dict], tone: bool) -> list[dict]:
        out = []
        for d in donut:
            i = by_key.get(d["key"])
            sh = i["shares"] if tone and i and i["counts"]["labelled"] else None
            out.append({**d, "pos": sh and sh["pos"], "neu": sh and sh["neu"], "neg": sh and sh["neg"]})
        return out

    span = f"{b.short(ctx['day'] - timedelta(days=1))}–{b.short(ctx['day'])}"
    bullets = []
    if online:
        bullets.append({"lead": "Online:", "text": f"{online[0]['label']} paling banyak diberitakan "
                                                   f"({b.fmt(online[0]['pct'])}% dari {b.fmt(online_total, 0)} berita)."})
    if sosial:
        bullets.append({"lead": "Media sosial:", "text": f"{sosial[0]['label']} paling banyak diunggah "
                                                         f"({b.fmt(sosial[0]['pct'])}% dari {b.fmt(social_total, 0)} unggahan)."})
    bullets.append({"lead": "Nada unggahan:", "text": f"{b.PENDING}; batang media sosial tampil abu-abu."})
    return {"type": "media_monitoring", "header": _header("MEDIA MONITORING", "Porsi isu di media daring dan media sosial", "chart"),
            "intro": f"Porsi ekspos tiap isu di {b.fmt(online_total, 0)} berita daring (24 jam) dan "
                     f"{b.fmt(social_total, 0)} unggahan media sosial (48 jam).",
            "donuts": [{"channel": "online", "title": f"Media Online · {span}", "center_label": "Online",
                        "center_sub": span, "items": online},
                       {"channel": "sosial", "title": "Media Sosial · 48 jam", "center_label": "Sosial",
                        "center_sub": "48 jam", "items": sosial}],
            "donut_caption": "Diagram perbandingan isu utama di media online dan media sosial",
            "sentiment_bars": [{"channel": "online", "title": "Porsi & sentimen topik di media online",
                                "items": bars(online, True)},
                               {"channel": "sosial", "title": "Porsi topik di media sosial (nada belum terukur)",
                                "items": bars(sosial, False)}],
            "bullets": bullets,
            "footnote": "Persentase = porsi ekspos suatu isu terhadap seluruh berita/unggahan yang terpetakan ke isu. "
                        + _src(ctx)}


def _klaster_topik(ctx: dict) -> dict:
    iss = ctx["iss"]
    online = sorted(iss, key=lambda i: -len(i["rows"]))[:5]
    sosial = sorted([i for i in iss if i["posts"]], key=lambda i: -sum(p["likes"] for p in i["posts"]))[:5]
    span = f"{b.short(ctx['day'] - timedelta(days=1))}–{b.short(ctx['day'])}".upper()
    return {"type": "klaster_topik",
            "header": _header("MEDIA MONITORING · KLASTER TOPIK", "Isu terbesar di media online dan media sosial", "search"),
            "columns": [
                {"channel": "online", "title": f"MEDIA ONLINE · {span}",
                 "cards": [{"key": i["key"], "title": i["label"], "sentiment": i["sentiment"], "text": _issue_line(i)}
                           for i in online]},
                {"channel": "sosial", "title": "MEDIA SOSIAL · 48 JAM",
                 "cards": [{"key": i["key"], "title": i["label"], "sentiment": "Belum terukur",
                            "text": f"{b.fmt(len(i['posts']), 0)} unggahan, {b.fmt(sum(p['likes'] for p in i['posts']), 0)} suka. "
                                    f"Teratas: “{b.clip(i['posts'][0]['text'], 130)}”"} for i in sosial]}],
            "urgent": {"title": "TIGA ISU PALING MENDESAK (Viral Meter)",
                       "issues": [_gauge_issue(i, _issue_line(i, 165)) for i in iss[:3]]},
            "footnote": _src(ctx, "; media sosial 48 jam (chip media sosial: nada belum terukur)")}


def _trend(ctx: dict) -> dict:
    """Hourly news index (mean of the first 24 h = 100) for the four highest-VM issues over 48 h."""
    end = ctx["end"].astimezone(WIB).replace(minute=0, second=0, microsecond=0)
    hours = [end - timedelta(hours=47 - k) for k in range(48)]
    series = []
    for i in ctx["iss"][:4]:
        n = [0] * 48
        for a in i["rows_48"]:
            k = 47 - int((end - a["published_at"].astimezone(WIB)).total_seconds() // 3600)
            if 0 <= k < 48:
                n[k] += 1
        base = sum(n[:24]) / 24 or sum(n) / 48 or 1
        series.append({"key": i["key"], "label": i["short"], "values": [round(100 * v / base) for v in n]})
    peak = max((max(s["values"]) for s in series), default=100)
    step = max(100, -(-peak // 4 // 100) * 100)
    ts = [h.strftime("%Y-%m-%dT%H:%M") for h in hours]
    notes = []
    for s in series:
        k = s["values"].index(max(s["values"]))
        notes.append(f"{s['label']} memuncak {hours[k].day}/{hours[k].month} pukul {hours[k]:%H}.00 "
                     f"(indeks {s['values'][k]})")
    return {"title": "Laju berita daring per jam (48 jam)", "y_label": "indeks (rerata 24 jam awal = 100)",
            "baseline": 100, "y_ticks": [step * k for k in range(5)],
            "x_ticks": [{"t": ts[k], "label": f"{hours[k].day}/{hours[k].month} {hours[k]:%H}.00"} for k in (5, 17, 29, 41)],
            "t": ts, "series": series, "note": ("; ".join(notes) + ".") if notes else b.PENDING}


def _group(tier: str, title: str, layout: str, iss: list[dict]) -> dict:
    return {"tier": tier, "title": title, "layout": layout,
            "issues": [{**_gauge_issue(i, _issue_line(i)), "level": i["level"] if tier != "rendah" else None}
                       for i in iss]}


def _potensi(ctx: dict) -> list[dict]:
    iss = ctx["iss"]
    tiers = {t: [i for i in iss if i["tier"] == t] for t in ("tinggi", "sedang", "rendah")}
    groups = []
    if tiers["tinggi"]:
        groups.append(_group("tinggi", "VIRAL METER TINGGI · diprediksi naik/memuncak dalam 24 jam", "rows", tiers["tinggi"]))
    p5 = {"type": "potensi_isu",
          "header": _header("POTENSI ISU 24 JAM KE DEPAN¹",
                            f"{len(tiers['tinggi'])} isu di zona merah Viral Meter" if iss else "Potensi isu", "alert"),
          "vm_chart": {"title": "Tingkat viral tiap isu (Viral Meter)", "thresholds": [55, 72],
                       "items": [{"key": i["key"], "label": i["short"], "vm": i["vm"], "tier": i["tier"]} for i in iss]},
          "trend_chart": _trend(ctx), "groups": groups,
          "explainer": {"title": "CARA MEMBACA VIRAL METER",
                        "intro": {"lead": "Viral Meter",
                                  "text": "mengukur seberapa cepat sebuah isu menyebar: porsi berita, sebaran media, "
                                          "dan lonjakan dibanding rata-rata hari sebelumnya (skala 0–100)."},
                        "legend": [{"tier": "tinggi", "lead": "Merah (di atas 72):", "text": "kemungkinan besar makin ramai dalam 24 jam."},
                                   {"tier": "sedang", "lead": "Kuning (55–72):", "text": "berpotensi naik bila ada pemicu."},
                                   {"tier": "rendah", "lead": "Abu-abu (55 ke bawah):", "text": "cukup dipantau."}]},
          "footnote": None}
    groups6 = []
    if tiers["sedang"]:
        groups6.append(_group("sedang", "VIRAL METER SEDANG · berpotensi naik bila ada pemicu", "rows", tiers["sedang"]))
    if tiers["rendah"]:
        groups6.append(_group("rendah", "VIRAL METER RENDAH · cukup dipantau", "compact", tiers["rendah"]))
    p6 = {"type": "potensi_isu_lanjutan",
          "header": _header("POTENSI ISU 24 JAM KE DEPAN¹ (LANJUTAN)", "Isu Viral Meter sedang dan rendah", "alert"),
          "groups": groups6,
          "notes": {"title": "¹ Catatan",
                    "items": ["Viral Meter dihitung dari berita daring (RSS, Google News, GDELT) 24 jam terakhir.",
                              "Porsi kontra dihitung dari berita tentang pemerintah yang sudah dilabel stance.",
                              f"Nada unggahan media sosial: {b.PENDING.lower()}."]},
          "level_defs": {"title": "Label Krisis, Siaga, Waspada",
                         "items": [{"level": "Waspada", "code": "L1", "text": "Isu ramai, porsi kontra belum dominan: pantau dan siapkan data."},
                                   {"level": "Siaga", "code": "L2", "text": "Isu ramai dengan porsi kontra besar: siapkan respons resmi dan juru bicara."},
                                   {"level": "Krisis", "code": "L3", "text": "Ditetapkan analis bila isu mengancam kepercayaan publik secara luas."}]},
          "rule": "Aturan edisi ini: Siaga bila Viral Meter di atas 72 dan porsi kontra minimal 60%, atau Viral Meter "
                  "minimal 60 dan porsi kontra minimal 50%; selain itu Waspada. Tanpa porsi kontra, label kosong.",
          "footnote": _src(ctx)}
    return [p5, p6]


def _top_item(i: dict) -> dict:
    if i["posts"]:
        p = i["posts"][0]
        return {"kind": "unggahan", "text": b.clip(p["text"], 110), "author": p["author_handle"] or p["platform"],
                "likes": p["likes"], "url": p["url"]}
    a = b.top_articles(i["rows"], 1)
    if a:
        return {"kind": "berita", "text": a[0]["title"], "author": a[0]["outlet"], "likes": None, "url": a[0]["url"]}
    return {"kind": "berita", "text": b.PENDING, "author": "-", "likes": None, "url": None}


def _program(ctx: dict) -> dict:
    progs = [i for i in ctx["iss"] if i["kind"] == "program"]
    items = [{"key": i["key"], "label": i["short"],
              "pro": round(i["pro"]) if i["pro"] is not None else None,
              "kontra": round(i["kontra"]) if i["kontra"] is not None else None} for i in progs]
    cards = []
    for i in progs:
        verdict = ("belum terukur" if i["kontra"] is None else
                   f"pro {round(i['pro'] or 0)}% · kontra {round(i['kontra'])}%")
        tone = "neutral" if i["kontra"] is None else "pos" if (i["pro"] or 0) >= i["kontra"] else "neg"
        cards.append({"key": i["key"], "label": i["label"], "medsos": None, "berita": verdict, "tone": tone,
                      "topics": [{"sentiment": b.sentiment_label(b.counts([a])), "label": b.clip(a["title"], 70)}
                                 for a in b.top_articles(i["rows"], 3)],
                      "top": _top_item(i)})
    reading = [{"lead": i["short"], "text": f"pro {round(i['pro'] or 0)}%, kontra {round(i['kontra'])}% di berita."}
               for i in progs if i["kontra"] is not None][:5]
    return {"type": "program_prioritas",
            "header": _header("MONITOR PROGRAM PRIORITAS PRESIDEN", "Program prioritas di pemberitaan 24 jam", "flag"),
            "pro_kontra": {"title": "Pro vs kontra di berita daring", "empty_label": "belum cukup berita berlabel",
                           "items": items},
            "reading": reading or [{"lead": None, "text": b.PENDING}],
            "programs_title": "TOPIK BERITA DAN UNGGAHAN TERATAS PER PROGRAM",
            "programs": cards,
            "footnote": _src(ctx, f"; unggahan media sosial 48 jam (pro/kontra medsos: {b.PENDING.lower()})")}


def _stance(a: dict) -> str | None:
    s = a.get("stance")
    return None if s is None else "pro" if s >= 0.25 else "kontra" if s <= -0.25 else "netral"


def _wib(t, fmt: str) -> str:
    t = t.astimezone(WIB)
    return fmt.format(d=t.day, m=t.month, mon=b.MON[t.month - 1], hm=t.strftime("%H.%M"))


def _shot(a: dict) -> str | None:
    """Phone screenshot of the article as a data URI (None when the page cannot be captured)."""
    with tempfile.TemporaryDirectory() as tmp:
        path = screenshots.capture(a["url"], Path(tmp) / "shot.jpg")
        return "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode() if path else None


def _agenda(ctx: dict, group: str, i: dict) -> list[dict]:
    icon = "star" if group == "PRIORITAS" else "shield"
    eyebrow = f"AGENDA SETTING · {group}"
    c, sh = i["counts"], i["shares"]
    top = b.top_articles(i["rows"], 5)
    pos = [a for a in i["rows"] if a["sentiment"] == "positif"]
    neg = [a for a in i["rows"] if a["sentiment"] == "negatif"]
    neu = [a for a in i["rows"] if a["sentiment"] == "netral"]
    likes = sum(p["likes"] for p in i["posts"])
    src = _src(ctx, "; media sosial 48 jam")
    sorotan = {"type": "agenda_sorotan", "header": _header(eyebrow, f"{i['label']}: sorotan media 24 jam", icon),
               "panel": {"group": group, "key": i["key"], "label": i["label"], "tugas_fungsi": _owners(i),
                         "vm": i["vm"], "tier": i["tier"], "level": i["level"] or "Waspada",
                         "level_code": LEVEL_CODE.get(i["level"] or "Waspada"),
                         "porsi_kontra": round(i["kontra"] if i["kontra"] is not None else sh["neg"]),
                         "trend": i["trend"]},
               "key_data": {"title": f"DATA KUNCI (berita {b.short(ctx['day'])}, medsos 48 jam)",
                            "items": [{"value": b.fmt(len(i["rows"]), 0), "label": "berita daring 24 jam", "tone": "warn"},
                                      {"value": b.fmt(len({a['outlet'] for a in i['rows']}), 0), "label": "media yang memberitakan", "tone": "warn"},
                                      {"value": f"{b.fmt(sh['neg'])}%", "label": "berita bernada negatif", "tone": "neg"},
                                      {"value": b.fmt(len(i["posts"]), 0), "label": "unggahan media sosial", "tone": "warn"},
                                      {"value": b.fmt(likes, 0), "label": "suka pada unggahan", "tone": "warn"}]},
               "sorotan": [{"label": f"SOROTAN MEDIA {b.short(ctx['day']).upper()}", "note": None,
                            "bullets": [{"lead": f"{a['outlet']}:", "text": a["title"]} for a in top]},
                           {"label": "MEDIA SOSIAL", "note": "(unggahan publik 48 jam, menurut jumlah suka)",
                            "bullets": [{"lead": f"{p['author_handle'] or p['platform']}:", "text": b.clip(p["text"], 180)}
                                        for p in i["posts"][:3]] or [{"lead": None, "text": "Belum ada unggahan terpetakan."}]}],
               "deepcontext": None,
               "peta_narasi": {"title": f"PETA NARASI {i['short'].upper()}",
                               "columns": [{"tone": "gov", "title": "Narasi positif (berita)",
                                            "items": [a["title"] for a in b.top_articles(pos, 4)] or ["Tidak ada berita positif."]},
                                           {"tone": "media", "title": "Narasi netral (berita)",
                                            "items": [a["title"] for a in b.top_articles(neu, 4)] or ["Tidak ada berita netral."]},
                                           {"tone": "public", "title": "Narasi kritis (berita)",
                                            "items": [a["title"] for a in b.top_articles(neg, 4)] or ["Tidak ada berita negatif."]}]},
               "footnote": src}
    kl = ", ".join(_owners(i))
    dos = [{"text": f"Prioritaskan kanal yang paling banyak memberitakan isu ini: {', '.join(i['top_outlets'])}.", "tag": None},
           {"text": f"Jawab {b.fmt(c['neg'], 0)} berita bernada negatif dengan data resmi dari {kl}.", "tag": None},
           {"text": "Pakai kata yang sudah dipakai media agar pesan mudah ditemukan.", "tag": None}]
    donts = [{"text": f"Jangan menanggapi tanpa data yang sudah dikonfirmasi {kl}.", "tag": None}]
    if neg:
        donts.append({"text": f"Jangan mengulang bingkai judul negatif: “{b.top_articles(neg, 1)[0]['title']}”.", "tag": None})
    strategi = {"type": "agenda_strategi", "header": _header(eyebrow, f"{i['label']}: strategi komunikasi", icon),
                "deepcontext": None, "clusters": None,
                "strategi": {"dos": dos, "donts": donts, "kata_kunci": b.keywords(i["rows"], 8) or None,
                             "tagar": b.hashtags(i["posts"], 4) or None, "pesan_kunci": _pesan(i, pos, neg)},
                "kontra_narasi": _kontra(i, neg),
                "footnote": f"Kluster komentar dan analisis deepcontext: {b.PENDING.lower()}. Kontra-narasi disusun dari "
                            "berita bernada negatif. " + src}
    shots = []
    for a in [a for a in b.top_articles(i["rows"], 20) if b.direct_url(a)][:SHOTS_PER_ISSUE]:
        shots.append({"kind": "news", "source": a["outlet"], "time": _wib(a["published_at"], "{d} {mon} {hm}"),
                      "caption": f"“{a['title']}”", "stance": _stance(a), "stats": None, "url": a["url"],
                      "image": _shot(a)})
    cards = [{"kind": "post_card", "platform": p["platform"].capitalize(), "handle": p["author_handle"] or "-",
              "time": _wib(p["published_at"], "{d}/{m} {hm} WIB"), "text": b.clip(p["text"], 200),
              "stats": f"{b.fmt(p['likes'], 0)} suka · {b.fmt(p['views'], 0)} tayangan", "url": p["url"],
              "caption": ""} for p in i["posts"][:3]]
    groups = [g for g in ({"title": "TANGKAPAN LAYAR BERITA", "items": shots},
                          {"title": "UNGGAHAN MEDIA SOSIAL TERATAS", "items": cards}) if g["items"]]
    bukti = {"type": "agenda_bukti", "header": _header(eyebrow, f"{i['label']}: bukti di media dan media sosial", icon),
             "screenshots": groups,
             "comments": {"pro": {"title": "TOP UNGGAHAN (nada belum terukur)", "tone": "neutral",
                                  "items": [{"platform": p["platform"].capitalize(), "handle": p["author_handle"] or "-",
                                             "time": _wib(p["published_at"], "{d}/{m} {hm} WIB"), "text": b.clip(p["text"], 200),
                                             "likes": p["likes"], "url": p["url"]} for p in i["posts"][3:6]]},
                          "kontra": {"title": f"KOMENTAR KONTRA: {b.PENDING}", "tone": "neg", "items": []}},
             "kontra_narasi": None,
             "footnote": f"Tangkapan layar diambil saat laporan dibuat. Komentar pro/kontra: {b.PENDING.lower()}. " + src}
    return [sorotan, strategi, bukti]


def _pesan(i: dict, pos: list[dict], neg: list[dict]) -> list[str]:
    kl = ", ".join(_owners(i)[:3])
    out = [f"{kl} menyampaikan data resmi terbaru tentang {i['short']}."]
    if pos:
        out.append(f"Perkuat yang sudah diberitakan: “{b.clip(b.top_articles(pos, 1)[0]['title'], 80)}”.")
    if neg:
        out.append(f"Jawab sorotan “{b.clip(b.top_articles(neg, 1)[0]['title'], 70)}” dengan fakta.")
    return out


def _kontra(i: dict, neg: list[dict]) -> dict | None:
    """Up to three negative headlines (one per outlet) as the claims to anticipate, aimed at the responsible K/L."""
    picked, outlets = [], set()
    for a in b.top_articles(neg, 20):
        if a["outlet"] not in outlets:
            picked.append(a)
            outlets.add(a["outlet"])
    if not picked:
        return None
    owners = _owners(i)
    targets = []
    for k, a in enumerate(picked[:3]):
        t = owners[k % len(owners)]
        targets.append({"target": t, "picture": {"name": t, "kind": "logo", "photo_key": t.lower()},
                        "risk": "tinggi" if i["tier"] == "tinggi" else "sedang", "claim": b.clip(a["title"], 60),
                        "bukti": f"{a['outlet']}: “{b.clip(a['title'], 120)}”",
                        "respons": f"data resmi {t} tentang {i['short']}."})
    return {"title": "ANTISIPASI KONTRA-NARASI: sasaran dan respons", "targets": targets}


def _usulan(ctx: dict) -> dict:
    rows = []
    for i in ctx["iss"][:8]:
        if i["kontra"] is not None:
            sent = {"label": f"Kontra {round(i['kontra'])}%", "tone": "neg" if i["kontra"] > (i["pro"] or 0) else "pos"}
        else:
            sent = {"label": f"Negatif {round(i['shares']['neg'])}%", "tone": "neutral"}
        rows.append({"tema": i["label"], "momentum": f"Viral Meter {b.fmt(i['vm'])}; {b.fmt(len(i['rows']), 0)} berita",
                     "sentimen": sent, "angle": f"Data resmi {', '.join(_owners(i))} tentang {i['short']}",
                     "kanal": ", ".join(i["top_outlets"]) or "-", "jubir": "; ".join(_owners(i)),
                     "waktu": f"{b.short(ctx['day'])}, {WHEN[i['tier']]}"})
    return {"type": "agenda_usulan",
            "header": _header("USULAN AGENDA SETTING BARU", f"{len(rows)} agenda menurut Viral Meter", "mic"),
            "rows": rows,
            "priority_note": "Prioritas eksekusi mengikuti urutan Viral Meter; isu Siaga didahulukan.",
            "footnote": "Dasar data: Viral Meter & porsi kontra edisi ini; kanal = media yang paling banyak memberitakan isu."}


def _arahan(ctx: dict) -> list[dict]:
    items = []
    for i in ctx["iss"][:8]:
        neg = b.top_articles([a for a in i["rows"] if a["sentiment"] == "negatif"], 1)
        items.append({"key": i["key"], "label": i["label"], "vm": i["vm"], "tier": i["tier"], "level": i["level"],
                      "waktu": f"{b.short(ctx['day'])}, {WHEN[i['tier']]}",
                      "tujuan": f"Menekan porsi berita negatif ({_neg_pct(i)}) pada isu {i['short']}.",
                      "pesan_kunci": f"Sampaikan data resmi {', '.join(_owners(i))} tentang {i['short']}.",
                      "kanal": ", ".join(i["top_outlets"]) or "-", "jubir": "; ".join(_owners(i)),
                      "kpi": f"Porsi berita negatif di bawah {_neg_pct(i)} dan Viral Meter di bawah {b.fmt(i['vm'])} "
                             f"pada edisi berikutnya.",
                      "risiko": f"Judul terkritis: “{neg[0]['title']}” ({neg[0]['outlet']})." if neg
                                else "Belum ada berita negatif pada isu ini."})
    pages, first = [], True
    for k in range(0, len(items), 5):
        pages.append({"type": "arahan_per_isu",
                      "header": _header("ARAHAN TINDAKAN BAKOM" + ("" if first else " (LANJUTAN)"),
                                        "Langkah per isu" + ("" if first else " (lanjutan)"), "flag"),
                      "intro": "Diurutkan menurut Viral Meter edisi ini." if first else None,
                      "items": items[k:k + 5], "jadwal": None,
                      "footnote": "Arahan ini rekomendasi Kedeputian I berdasarkan data edisi; keputusan tetap pada pimpinan."})
        first = False
    return pages


def _sumber(ctx: dict) -> dict:
    groups = [{"title": i["short"].upper(),
               "links": [{"label": f"{a['outlet']}: {a['title']}", "url": a["url"]} for a in b.top_articles(i["rows"], 4)]}
              for i in ctx["iss"][:8] if i["rows"]]
    half = (len(groups) + 1) // 2
    return {"type": "sumber", "header": _header("SUMBER & TAUTAN UTAMA", "Rujukan berita per isu", "doc"),
            "columns": [groups[:half], groups[half:]],
            "footnote": "Daftar lengkap artikel ada di dashboard COMINT. Ikon seksi: ikon garis Bakom COMINT."}

"""Daily Brief Lite data from the DB, in the shape of tests/fixtures/reports/daily_lite_26okt.json (the contract).

Window: the closed edition D = D-1 07:00 -> D 07:00 WIB (build_common.edition_end, as the dashboard) for news; social
posts over the 48 h before D 07:00 (the reference's "media sosial 24–26 Okt"): shares and volumes use the last 24 h,
the 24 h growth compares it with the 24 h before, the top video comes from all 48 h. Viral Meter and tier come from
issue_snapshots; sentiment from articles.sentiment; MAS from scores.mas.

Levels follow the reference: Siaga = VM ≥ 60 and PRS ≤ −20, or VM > 72 and PRS < 0; Pantau = VM < 55; else
Waspada. PRS per issue = scores.by_issue over the labelled comments of the 48 h social window (scores.load_comments)
and the issue's posts and headlines. Without comment data (no table, nothing labelled) PRS is None: Siaga then falls
back to the kontra-share rule of score.level_of (the snapshot level) and the footnotes say so. Pantau is derived here
from the VM; the DB level stays waspada/siaga/null. Without PRS the quadrant runs on the headline stance (axis
"kontra": % pro − % kontra of the labelled government headlines) and PRS stays out of titles and narrative. With
comments, the social half of the Presiden / Bakom rings is the stance of the comments on posts naming them.
Sentences are deterministic facts that writer.py may rewrite (the worker runs it; this module does not);
data["summary"] is the WhatsApp text that goes with the PDF.
"""
import statistics
from datetime import date, timedelta

import psycopg

from ..config import WIB
from . import build_common as b
from . import charts, scores
from .build_daily import WHEN, _issue, _issue_line

TABLE_PAGES = (3, 3, 4)  # rows per "Tabel Isu Siaga & Waspada" page; the rest go to the short table
KRITIS = 8  # "Isu Kritis" pages: the riskiest issues (level, then Viral Meter, then reaction)
SOCIAL_HOURS = 48  # social posts read for the edition (24 h shares + the 24 h before for growth)
LEVELS = ("Siaga", "Waspada", "Pantau")
STRONG_KONTRA = -30  # a Pantau issue this kontra (PRS, or % pro − % kontra without it) still gets an Isu Kritis page
MIN_GROWTH = 5  # posts in the last 24 h before an issue's 24 h growth is quoted
MIN_SENTIMENT = 10  # labelled headlines before a subject's sentiment split is more than indicative
QUADRANT = {"krisis": "Krisis Prioritas", "amplifikasi": "Amplifikasi", "pantau": "Pantau & Peluang",
            "peluang": "Pantau & Peluang"}
AXIS = {"prs": "PRS", "kontra": "sikap"}  # short axis name in the quadrant's text
MAS_NOTE = ("Cara membaca: MAS (Media Agenda Score) = arah judul berita, berbobot porsi tiap media dalam 30 hari, "
            "−100 kontra s.d. +100 pro pemerintah.")
PRS_NOTE = ("PRS (Public Reaction Score) = reaksi publik dari komentar warga, judul unggahan, dan judul berita, −100 "
            "kontra s.d. +100 pro pemerintah; * = indikatif.")
LEVEL_RULE = "Siaga = VM ≥60 dan PRS ≤ −20 (atau VM >72 dan PRS negatif); Waspada = VM ≥55; Pantau = di bawah 55."
LEVEL_FALLBACK = "Selama PRS belum terhubung, Siaga = VM >72 dan judul kontra ≥60%, atau VM ≥60 dan kontra ≥50%."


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
    comments = scores.load_comments(con, end - timedelta(hours=SOCIAL_HOURS), end)
    named, _ = scores.on_posts_naming(comments, officials + [i for i in b.institutions(con) if i["abbr"] == "Bakom"])
    return compose({
        "day": day, "end": end, "start": start, "meta": meta, "rows": rows,
        "snaps": [s for s in b.snapshots(con, day) if s["key"] in meta],
        "posts": [p for p in b.social(con, end - timedelta(hours=SOCIAL_HOURS), end) if p["issue_key"] in meta],
        "weights": scores.outlet_weights(con, end), "formula": formula and formula["f"],
        "presiden": hits.get("prabowo-subianto", []),
        "bakom": list({a["id"]: a for k in bakom for a in hits.get(k, [])}.values()),
        "comments": comments, "prs_target": scores.prs_settings(con)["per_issue"] if comments else None,
        "comments_presiden": named.get("prabowo-subianto", []) if comments else None,
        "comments_bakom": list({c["id"]: c for k in bakom for c in named.get(k, [])}.values()) if comments else None})


build_daily_lite = build  # `python -m bakom_pipeline report --kind daily_lite`


def level(vm: float, prs: float | None, fallback: str | None) -> str:
    """The reference's three levels. fallback = the snapshot level (score.level_of, kontra share), used for Siaga
    only while PRS is missing."""
    siaga = (vm >= 60 and prs <= -20) or (vm > 72 and prs < 0) if prs is not None else fallback == "Siaga"
    return "Siaga" if siaga else "Pantau" if vm < 55 else "Waspada"


def compose(ctx: dict) -> dict:
    """The report from the edition's rows (no DB): see build() for the keys of ctx."""
    day, end, start = ctx["day"], ctx["end"], ctx["start"]
    issue_rows = [a for a in ctx["rows"] if a["issue_key"] in ctx["meta"]]
    posts = [p for p in ctx["posts"] if p["published_at"] > start]  # the last 24 h
    before = [p for p in ctx["posts"] if p["published_at"] <= start]
    by_issue, posts_by = b.by(issue_rows, lambda a: a["issue_key"]), b.by(posts, lambda p: p["issue_key"])
    before_by = b.by(before, lambda p: p["issue_key"])
    reaction = scores.by_issue(ctx.get("comments"), ctx["posts"], issue_rows,
                               ctx.get("prs_target") or scores.PRS_DEFAULTS["per_issue"])
    comments_by = b.by(ctx.get("comments") or [], lambda c: c["issue_key"])
    iss = []
    for s in ctx["snaps"]:
        i = _issue(s, ctx["meta"][s["key"]], by_issue.get(s["key"], []), posts_by.get(s["key"], []))
        r = reaction.get(s["key"])
        mas, prs = scores.mas(i["rows"], ctx["weights"]), s.get("prs", scores.value(r))
        net = round(i["pro"] - i["kontra"], 1) if i["kontra"] is not None and i["pro"] is not None else None
        iss.append({**i, "mas": mas, "prs": prs, "prs_indicative": bool(s.get("prs_indicative", scores.indicative(r))),
                    "net": net, "comments": comments_by.get(s["key"], []),
                    "stance": _stance(prs if prs is not None else mas), "level": level(s["vm"], prs, s["level"]),
                    "posts_before": len(before_by.get(s["key"], []))})
    social_from = (end - timedelta(hours=SOCIAL_HOURS)).astimezone(WIB).date()
    ctx = {**ctx, "iss": iss, "issue_rows": issue_rows, "posts": posts, "posts48": ctx["posts"],
           "as_of": b.as_of_label(end), "prev": b.short(day - timedelta(days=1)),
           "period": f"{b.short(start.astimezone(WIB).date())} {start.astimezone(WIB):%H.%M} – "
                     f"{b.short(day)} {end.astimezone(WIB):%H.%M} WIB",
           "social_span": b.span(social_from, day),
           "fallback": any(i["prs"] is None for i in iss)}
    kritis = _kritis_issues(iss)
    pages = [_ringkasan(ctx), _media(ctx), _viral_meter(ctx), _kuadran(ctx), _sentimen(ctx), *_tabel(ctx),
             *[_kritis(ctx, i, k + 1, len(kritis)) for k, i in enumerate(kritis)]]
    t = end.astimezone(WIB)
    data = {"kind": "daily_lite", "date": day.isoformat(), "date_label": b.date_label(day), "data_as_of": ctx["as_of"],
            "classification": "DOKUMEN INTERNAL", "title": "Daily Brief Lite",
            "cover": {"lede": _lede(ctx),
                      "data_label": f"DATA PER {t.day} {b.MON[t.month - 1].upper()} {t.year}, PUKUL {t:%H.%M} WIB",
                      "data_note": f"Berita daring {ctx['period']} · media sosial {ctx['social_span']} · {len(iss)} isu"},
            "pages": pages, "_sumber": b.sources([(i["label"], i["rows"], i["posts"]) for i in iss])}
    data["summary"] = _summary(ctx, data)
    data["_summary"] = lambda d: _summary(ctx, d)  # writer.write recomposes it from the rewritten arahan
    return data


def _kritis_issues(iss: list[dict]) -> list[dict]:
    """The Isu Kritis pages by risk: level, then Viral Meter, then reaction (most kontra first). Pantau issues stay
    out, except the most kontra one when its reaction is strongly negative (it takes the last page)."""
    risk = sorted(iss, key=lambda i: (LEVELS.index(i["level"]), -i["vm"], _reaction(i) if _reaction(i) is not None else 0))
    picks = [i for i in risk if i["level"] != "Pantau"][:KRITIS]
    strong = sorted([i for i in iss if i["level"] == "Pantau" and (_reaction(i) or 0) <= STRONG_KONTRA], key=_reaction)
    if strong:
        picks = picks[:KRITIS - 1] + strong[:1]
    return picks


# ---------------------------------------------------------------------------- helpers

def _stance(v: float | None) -> str | None:
    """Stance in words from PRS, or MAS while PRS is missing (the table's "sikap")."""
    if v is None:
        return None
    return ("kontra kuat" if v <= -30 else "cenderung kontra" if v <= -10 else "berimbang" if v < 10
            else "cenderung pro" if v < 30 else "pro kuat")


def _mas(i: dict) -> str:
    return "belum ada" if i["mas"] is None else charts.snum(float(i["mas"]))


def _reaction(i: dict) -> float | None:
    """How pro (+) or kontra (−) the issue is received: PRS, or % pro − % kontra of the headlines without it."""
    return i["prs"] if i["prs"] is not None else i["net"]


def _reaction_text(i: dict) -> str:
    """'PRS −33,1*' or 'kontra 68,8% vs pro 12,5%' (headline shares while PRS is missing)."""
    if i["prs"] is not None:
        return f"PRS {_prs(i)}"
    return f"judul kontra {b.fmt(i['kontra'])}%, pro {b.fmt(i['pro'])}%" if i["kontra"] is not None else "—"


def _prs(i: dict) -> str:
    return charts.score_text(i["prs"], i["prs_indicative"])


def _owners(i: dict) -> list[str]:
    """The issue's responsible ministries (issues.responsible_kl); none mapped = none named (no Bakom default)."""
    return i["kl"]


def _who(i: dict, n: int = 3) -> str:
    return ", ".join(_owners(i)[:n]) or "K/L terkait"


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
    return (f"Sumber: berita daring {ctx['period']}; media sosial {ctx['social_span']} (volume unggahan 24 jam "
            "dibanding 24 jam sebelumnya, video teratas 48 jam).")


def _level_note(ctx: dict) -> str:
    return LEVEL_RULE + (f" {LEVEL_FALLBACK}" if ctx["fallback"] else "")


def _score_note(ctx: dict) -> str:
    """How to read MAS and PRS; "—" = no PRS for the issue yet."""
    pending = f"PRS (Public Reaction Score, dari komentar warga): {b.PENDING.lower()} (—)."
    return f"{MAS_NOTE} {PRS_NOTE if not ctx['fallback'] else pending}"


def _table_note(ctx: dict) -> str:
    """The tables' footnote: one line shorter than _score_note (the 4-row page has no room to spare)."""
    mas = "MAS = arah judul berita berbobot media, PRS = reaksi publik; −100 kontra s.d. +100 pro pemerintah."
    return mas + (f" PRS {b.PENDING.lower()} (—)." if ctx["fallback"] else " * = indikatif.")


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
        reacted = sorted([i for i in iss if i["prs"] is not None], key=lambda i: i["prs"])
        if reacted:
            temuan.append({"label": "Reaksi publik",
                           "text": f"{sum(i['prs'] < 0 for i in reacted)} dari {len(iss)} isu ber-PRS negatif. "
                                   "Paling kontra: " + _fit([f"{i['short']} ({_prs(i)})" for i in reacted[:4]], 150)})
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
                           + (f". {b.fmt(len(ctx['comments']), 0)} komentar warga berlabel menjadi dasar PRS."
                              if ctx.get("comments") else f". Nada unggahan dan PRS: {b.PENDING.lower()}.")})
    items = [{"when": f"{b.DAYS[day.weekday()]} {b.short(day)}, {WHEN[i['tier']]}",
              "text": b.clip(f"{i['label']}: " + (f"data resmi {', '.join(_owners(i)[:3])}" if _owners(i) else
                                                   "siapkan data resmi") + "; jawab "
                             f"{b.fmt(i['counts']['neg'], 0)} berita bernada negatif.", 130),
              "owners": _owners(i) or ["—"], "_ctx": b.grounding(i["rows"], 4)} for i in _kritis_issues(iss)[:5]]
    return {"type": "lite_ringkasan", "eyebrow": "RINGKASAN EKSEKUTIF", "title": b.clip(title, 110),
            "intinya": b.clip(intinya, 480), "temuan": temuan[:5],
            "arahan": {"title": "ARAHAN TINDAKAN BAKOM · 24–72 JAM", "items": items},
            "footnote": f"Sumber: berita daring {ctx['period']}; media sosial {ctx['social_span']}. {len(iss)} isu. "
                        "Viral Meter: halaman Peta Isu."
                        + (" PRS belum terhubung; Siaga sementara dari porsi judul berita kontra." if ctx["fallback"] else "")}


def _donut(items: list[tuple[str, int]], total: int) -> list[dict]:
    """Top 9 by count + 'Isu lain', percent of total."""
    items = sorted([x for x in items if x[1]], key=lambda x: -x[1])
    rest = sum(n for _, n in items[9:])
    return ([{"label": label, "pct": b.pct(n, total)} for label, n in items[:9]]
            + ([{"label": "Isu lain", "pct": b.pct(rest, total)}] if rest else []))


def _comment_tone(comments: list[dict]) -> dict:
    """{pos, neu, neg} % of an issue's labelled comments; None each without any."""
    p = scores.prs(comments) if comments else None
    if not p:
        return {"pos": None, "neu": None, "neg": None}
    sp = p["split"]
    return {"pos": round(sp["pro"]), "neu": round(100 - round(sp["pro"]) - round(sp["kontra"])), "neg": round(sp["kontra"])}


def _tone(posts: list[dict]) -> dict:
    """{pos, neu, neg} % of the posts with a stance (−1..+1, cut as label.SENTIMENT_CUT); None each without any."""
    st = [p["stance"] for p in posts if p.get("stance") is not None]
    if not st:
        return {"pos": None, "neu": None, "neg": None}
    pos, neg = sum(v >= 0.25 for v in st), sum(v <= -0.25 for v in st)
    return {"pos": round(100 * pos / len(st)), "neu": round(100 * (len(st) - pos - neg) / len(st)),
            "neg": round(100 * neg / len(st))}


def _growth(iss: list[dict]) -> list[tuple[dict, int]]:
    """(issue, % change of its posts vs the 24 h before), biggest rise first; issues with too few posts or none
    the day before are left out."""
    g = [(i, round(100 * (len(i["posts"]) - i["posts_before"]) / i["posts_before"])) for i in iss
         if len(i["posts"]) >= MIN_GROWTH and i["posts_before"]]
    return sorted([x for x in g if x[1] > 0], key=lambda x: -x[1])


def _media(ctx: dict) -> dict:
    iss = ctx["iss"]
    n_online, n_social = len(ctx["issue_rows"]), len(ctx["posts"])
    online = sorted([i for i in iss if i["rows"]], key=lambda i: -len(i["rows"]))
    social = sorted([i for i in iss if i["posts"]], key=lambda i: -len(i["posts"]))
    by_comments = bool(ctx.get("comments"))  # social bars = the stance of the issue's labelled comments
    toned = by_comments or any(p.get("stance") is not None for p in ctx["posts"])
    tone = (lambda i: _comment_tone(i["comments"])) if by_comments else (lambda i: _tone(i["posts"]))
    span = f"{b.short(ctx['day'] - timedelta(days=1))}–{b.short(ctx['day'])}"
    panels = [
        {"title": f"Media Online · {span}", "center": "Online", "center_sub": span,
         "bars_title": "Porsi & sentimen topik di media daring",
         "donut": _donut([(i["short"], len(i["rows"])) for i in online], n_online),
         "bars": [{"label": i["short"], "pct": b.pct(len(i["rows"]), n_online),
                   **{k: round(v) for k, v in i["shares"].items()}} for i in online[:10]]},
        {"title": "Media Sosial · 24 jam", "center": "Media", "center_sub": "Sosial",
         "bars_title": "Porsi & sikap topik di media sosial" if toned else "Porsi topik di media sosial (sikap belum terukur)",
         "donut": _donut([(i["short"], len(i["posts"])) for i in social], n_social),
         "bars": [{"label": i["short"], "pct": b.pct(len(i["posts"]), n_social), **tone(i)}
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
        growth = _growth(iss)
        if growth:
            text += " Kenaikan 24 jam tertinggi: " + _names([f"{i['short']} (+{g}%)" for i, g in growth[:3]]) + "."
        bullets.append({"label": "Media sosial:", "text": b.clip(text, 230)})
    top = max(ctx["posts48"], key=lambda p: p["views"], default=None)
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
                        f"{_src(ctx)} Warna batang media daring = sentimen judul berita; warna batang media sosial = "
                        + ("proporsi sikap komentar warga per topik (sampel komentar berlabel)." if by_comments
                           else "proporsi sikap unggahan per topik." if toned else f"sikap unggahan, {b.PENDING.lower()} "
                                                                             "(batang abu-abu).")}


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
    f = (ctx.get("formula") or "").strip().rstrip(".")
    # score.formula() may already be a full sentence ("Viral Meter = …"): do not name the meter twice
    head = (f"{f} (edisi {ctx['as_of']})" if f.lower().startswith("viral meter") else
            f"Viral Meter edisi {ctx['as_of']}" + (f": {f}" if f else ""))
    return {"type": "lite_viral_meter", "eyebrow": "PETA ISU · VIRAL METER", "title": b.clip(title, 110),
            "prev_label": ctx["prev"],
            "issues": [{"label": i["label"], "vm": i["vm"], "prev": i["vm_prev"]} for i in iss],
            "reading": {"title": "Cara membaca Viral Meter",
                        "text": "Viral Meter ibarat speedometer isu, angkanya 0 sampai 100. Makin besar, makin banyak "
                                "diberitakan dan makin cepat bertambah. Dihitung dari porsi dan jangkauan berita daring "
                                "serta lonjakannya dibanding hari-hari sebelumnya."},
            "changes": changes[:4],
            "footnote": f"{head}. Penanda garis = posisi edisi {ctx['prev']}. "
                        f"{len(iss)} isu dipantau."}


def _kuadran(ctx: dict) -> dict:
    """axis "prs" once comment data exists; until then "kontra": % pro − % kontra of the labelled government headlines
    (the snapshot's shares, the same data the fallback Siaga rule reads), handover-laporan-v2.md."""
    axis = "prs" if any(i["prs"] is not None for i in ctx["iss"]) else "kontra"
    x = (lambda i: i["prs"]) if axis == "prs" else (lambda i: i["net"])
    iss = [i for i in ctx["iss"] if x(i) is not None]
    median = round(statistics.median(i["vm"] for i in ctx["iss"]), 1) if ctx["iss"] else 0.0
    quad = {}
    for i in iss:
        quad.setdefault(QUADRANT[charts.quadrant_of(x(i), i["vm"], median)], []).append(i)
    xs = (lambda i: _prs(i)) if axis == "prs" else (lambda i: charts.snum(i["net"]))
    posisi = [{"label": q, "text": _fit([f"{i['short']} (VM {_vm(i)}; {AXIS[axis]} {xs(i)})" for i in quad[q]], 230)}
              for q in dict.fromkeys(QUADRANT.values()) if q in quad]
    kontra = sum(x(i) < 0 for i in iss)
    amp = [i["short"] for i in quad.get("Amplifikasi", [])]
    lead = (f"PRS (Public Reaction Score): {kontra} dari {len(iss)} isu kontra" if axis == "prs"
            else f"Judul berita lebih banyak kontra daripada pro di {kontra} dari {len(iss)} isu")
    title = lead + (f"; {_names(amp[:3])} di Amplifikasi" if amp else "")
    if axis == "prs":
        eyebrow = "PETA KUADRAN TOPIK · PRS (PUBLIC REACTION SCORE) × VIRAL METER"
        reading = ("Makin ke atas, makin viral. Sumbu mendatar = PRS (Public Reaction Score): reaksi publik (kanan = "
                   "pro, kiri = kontra pemerintah), bukan arah judul berita. Besar lingkaran = jumlah berita 24 jam.")
        xnote = ("Sumbu X = PRS (Public Reaction Score): reaksi publik per isu dari komentar warga, judul unggahan, dan "
                 "judul berita, −100 kontra s.d. +100 pro pemerintah; * = indikatif.")
    else:
        eyebrow = "PETA KUADRAN TOPIK · SIKAP JUDUL BERITA × VIRAL METER"
        reading = ("Makin ke atas, makin viral. Sumbu mendatar = sikap judul berita: porsi judul pro dikurangi porsi "
                   "judul kontra pemerintah (kanan = pro, kiri = kontra). Besar lingkaran = jumlah berita 24 jam.")
        xnote = ("Sumbu X = % judul berita pro − % judul kontra pemerintah per isu (judul berlabel soal pemerintah, "
                 f"−100 s.d. +100); sementara, karena PRS (Public Reaction Score, dari komentar warga) {b.PENDING.lower()}.")
    return {"type": "lite_kuadran", "eyebrow": eyebrow, "title": b.clip(title, 110), "axis": axis, "median_vm": median,
            "points": [{"label": i["short"], "vm": i["vm"], "x": float(x(i)),
                        "indicative": axis == "prs" and i["prs_indicative"], "volume": len(i["rows"])} for i in iss],
            "reading": {"title": "Cara membaca peta ini", "text": reading},
            "posisi": posisi,
            "footnote": f"{xnote} Sumbu Y = Viral Meter {ctx['as_of']}. Garis tengah = median Viral Meter "
                        f"{len(ctx['iss'])} isu ({b.fmt(median)}) dan {AXIS[axis]} 0. Ukuran lingkaran = jumlah berita "
                        "24 jam. MAS (Media Agenda Score, arah judul berita berbobot media) ada di Tabel Isu."}


def _subject(ctx: dict, title: str, who: str, rows: list[dict], n: int, comments: list[dict] | None = None) -> dict:
    """Sentiment of the headlines naming one subject; with comments (on posts naming it) the social split is theirs
    and the ring the mean of online and social, equal weights; without, the ring is online only. Under
    MIN_SENTIMENT labelled headlines the split is flagged small (one article would read as 100%). The bullets are
    short facts per issue, not headlines: "evidence" holds the headlines for writer.py to paraphrase from."""
    c = b.counts(rows)
    sh = b.shares(c)

    def themes(sent: str) -> list[str]:
        hit = [a for a in rows if a["sentiment"] == sent]
        groups = sorted(b.by(hit, lambda a: a["issue_key"] if a["issue_key"] in ctx["meta"] else "").items(),
                        key=lambda kv: (kv[0] == "", -len(kv[1])))
        return [f"{ctx['meta'][k]['short'] if k else 'Di luar isu pantauan'}: {b.fmt(len(g), 0)} berita {sent} "
                f"menyebut {who} (Media Online)" for k, g in groups[:n]]

    sp = (scores.prs(comments) or {}).get("split") if comments else None
    social = {"pos": sp["pro"], "neg": sp["kontra"]} if sp else None
    ring = ({k: round((sh[k] + social[k]) / 2, 1) for k in ("pos", "neg")} if social and c["labelled"] else
            social if social else {"pos": sh["pos"], "neg": sh["neg"]})
    return {"title": title, "pos": ring["pos"], "neg": ring["neg"],
            "neu": sh["neu"] if not social else round(100 - ring["pos"] - ring["neg"], 1),
            "online": {"pos": sh["pos"], "neg": sh["neg"]}, "social": social,
            "n": c["labelled"], "small": c["labelled"] < MIN_SENTIMENT,
            "positives": themes("positif"), "negatives": themes("negatif"),
            "evidence": {s: [{"judul": a["title"], "media": a["outlet"],
                              "isu": ctx["meta"][a["issue_key"]]["short"] if a["issue_key"] in ctx["meta"] else None}
                             for a in b.top_articles([a for a in rows if a["sentiment"] == s], 5)]
                         for s in ("positif", "negatif")}}


def _sentimen(ctx: dict) -> dict:
    cp, cb = ctx.get("comments_presiden"), ctx.get("comments_bakom")
    pres = _subject(ctx, "SENTIMEN TERHADAP PRESIDEN PRABOWO", "Presiden", ctx["presiden"], 3, cp)
    bak = _subject(ctx, "SENTIMEN TERHADAP BAKOM RI", "Bakom", ctx["bakom"], 2, cb)
    social = (f"Sentimen media sosial: {b.PENDING.lower()}; lingkaran = Media Online saja." if cp is None else
              f"Sikap komentar media sosial {ctx['social_span']}: {b.fmt(len(cp), 0)} soal Presiden, "
              f"{b.fmt(len(cb), 0)} soal Bakom" + ("; sampel kecil, indikatif" if min(len(cp), len(cb)) < MIN_SENTIMENT else "")
              + ". Lingkaran = rata-rata Media Online dan Media Sosial, bobot sama.")
    word = lambda s, rows: (f"sampel kecil ({b.fmt(s['n'], 0)} berita)" if s["small"] else
                            f"berita {b.sentiment_label(b.counts(rows)).lower()} ({b.fmt(s['pos'])}% positif, "
                            f"{b.fmt(s['neg'])}% negatif)")
    small = [f"{name} hanya {b.fmt(s['n'], 0)} berita berlabel (sampel kecil, indikatif)"
             for name, s in (("Presiden", pres), ("Bakom", bak)) if s["small"] and s["n"]]
    return {"type": "lite_sentimen", "eyebrow": "SENTIMEN",
            "title": b.clip(f"Presiden: {word(pres, ctx['presiden'])}; Bakom: {word(bak, ctx['bakom'])}", 110),
            "subjects": [pres, bak],
            "footnote": f"Sentimen judul berita daring {ctx['period']} yang menyebut Presiden "
                        f"({b.fmt(len(ctx['presiden']), 0)} berita) atau Bakom ({b.fmt(len(ctx['bakom']), 0)} berita)"
                        + (f"; {'; '.join(small)}" if small else "") + f". {social}"}


def _row(i: dict, no: int) -> dict:
    return {"no": no, "vm": i["vm"], "mas": i["mas"], "prs": i["prs"], "prs_indicative": i["prs_indicative"],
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
            "footnote": f"Viral Meter (VM) 0–100, {ctx['as_of']}. {_level_note(ctx)} Sikap = "
                        + ("PRS. " if not ctx["fallback"] else "MAS. ") + f"Narasumber: {b.PENDING.lower()}. "
                        + _table_note(ctx)})
    rest = iss[sum(TABLE_PAGES):]
    if rest:
        lv = _levels(rest)
        worst = min((i for i in rest if _reaction(i) is not None), key=_reaction, default=None)
        why = (f"PRS paling kontra: {worst['short']} ({_prs(worst)})" if worst and worst["prs"] is not None else
               f"judul paling kontra: {worst['short']} (kontra {b.fmt(worst['kontra'])}%)" if worst else "")
        pages.append({
            "type": "lite_tabel_ringkas", "eyebrow": "TABEL ISU RINGKAS · WASPADA & PANTAU",
            "title": b.clip(f"{len(rest)} isu lain: {lv['Waspada']} Waspada, {lv['Pantau']} Pantau"
                            + (f"; {why}" if why else ""), 110),
            "rows": [{**_row(i, sum(TABLE_PAGES) + j + 1), "isu": i["label"], "ringkasan": _issue_line(i, 190),
                      "sumber": _home(i), "_ctx": b.grounding(i["rows"], 3)}
                     for j, i in enumerate(rest)],
            "footnote": f"Level: {_level_note(ctx)} Urutan menurut Viral Meter (VM). {_table_note(ctx)}"})
    return pages


def _kritis(ctx: dict, i: dict, k: int, n: int) -> dict:
    sh, top, neg = i["shares"], b.top_articles(i["rows"], 1), _neg_top(i)
    prev = f"kemarin {b.fmt(i['vm_prev'])}" if i["vm_prev"] is not None else "baru dipantau"
    analisis = [f"{i['level']} ({_vm(i)}; {prev}). {b.fmt(len(i['rows']), 0)} berita dari "
                f"{b.fmt(len({a['outlet'] for a in i['rows']}), 0)} media dalam 24 jam"
                + (f"; {b.fmt(sh['pos'])}% positif, {b.fmt(sh['neg'])}% negatif." if i["counts"]["labelled"] else ".")
                + (f" Masuk Isu Kritis karena reaksinya sangat kontra ({_reaction_text(i)})." if i["level"] == "Pantau" else "")]
    if i["prs"] is not None:
        analisis.append(f"PRS (Public Reaction Score) {_prs(i)}: reaksi publik {i['stance']}."
                        + (f" MAS (Media Agenda Score) {_mas(i)}." if i["mas"] is not None else ""))
    elif i["mas"] is not None:
        analisis.append(f"MAS (Media Agenda Score) {_mas(i)}: judul berita {_stance(i['mas'])}."
                        + (f" Judul teratas: “{b.clip(top[0]['title'], 150)}” ({top[0]['outlet']})." if top else ""))
    risk = f"Risiko: judul paling kritis “{b.clip(neg['title'], 150)}” ({neg['outlet']})." if neg else "Belum ada berita bernada negatif."
    if i["posts"]:
        p = max(i["posts"], key=lambda p: p["views"])
        risk += (f" {b.fmt(len(i['posts']), 0)} unggahan media sosial"
                 + (f"; teratas ditonton {b.fmt(p['views'], 0)} kali." if p["views"] else
                    f"; teratas {b.fmt(p['likes'], 0)} suka." if p["likes"] else "."))
    analisis.append(risk)
    kl = _who(i)
    outlets = ", ".join(i["top_outlets"])
    rek = [f"{kl}: sampaikan data resmi terbaru soal {i['short']} {WHEN[i['tier']]}" + (f", lewat {outlets}." if outlets else ".")]
    if neg:
        rek.append(f"Jawab sorotan “{b.clip(neg['title'], 90)}” dengan fakta; jangan mengulang bingkai judulnya.")
    elif top:
        rek.append(f"Perkuat yang sudah diberitakan: “{b.clip(top[0]['title'], 100)}”.")
    rek.append(f"Indikator: porsi berita negatif di bawah {b.fmt(sh['neg'])}% dan Viral Meter di bawah {_vm(i)} "
               "pada edisi berikutnya.")
    return {"type": "lite_isu_kritis", "eyebrow": f"ISU KRITIS {k}/{n}", "title": "ANALISIS & REKOMENDASI",
            "headline": _isu(i, 120), "_ctx": b.grounding(i["rows"], 8), "vm": i["vm"], "mas": i["mas"], "prs": i["prs"],
            "prs_indicative": i["prs_indicative"],
            "analisis": [b.clip(t, 300) for t in analisis], "rekomendasi": [b.clip(t, 200) for t in rek],
            "footnote": f"Data {ctx['as_of']}. Sumber: tautan di Tabel Isu; berita daring dan unggahan publik "
                        f"{ctx['period']}. Gauge = Viral Meter isu. {_score_note(ctx)}"}


# ---------------------------------------------------------------------------- WhatsApp summary

def _fact(i: dict) -> str:
    """One fact line for the WhatsApp summary: volume and tone, then the top headline."""
    top = b.top_articles([a for a in i["rows"] if a["lang"] == "id"] or i["rows"], 1)
    s = (f"{b.fmt(len(i['rows']), 0)} berita dari {b.fmt(len({a['outlet'] for a in i['rows']}), 0)} media"
         + (f", {b.fmt(i['shares']['neg'])}% negatif" if i["counts"]["labelled"] else ""))
    return s + (f"; “{b.clip(top[0]['title'], 90)}” ({top[0]['outlet']})." if top else ".")


def _vm_line(i: dict, first: bool) -> str:
    """'Viral Meter 81,1 (kemarin 75,3), PRS −30,0*' (the first issue of a group) or 'VM 81,1 ...'."""
    prev = f"kemarin {b.fmt(i['vm_prev'])}" if i["vm_prev"] is not None else "baru"
    return (f"{'Viral Meter' if first else 'VM'} {_vm(i)} ({prev})"
            + (f", PRS (Public Reaction Score) {_prs(i)}" if first and i["prs"] is not None
               else f", PRS {_prs(i)}" if i["prs"] is not None else ""))


def _summary(ctx: dict, data: dict) -> str:
    """The WhatsApp text that goes with the PDF (modelled on the 26 Okt reference): an operator note, then the
    summary itself: header, issues by level with one fact each, perception of Presiden and Bakom, main directions."""
    iss, day = ctx["iss"], ctx["day"]
    lv = _levels(iss)
    new = [i["short"] for i in iss if i["vm_prev"] is None]
    pages = len(data["pages"]) + 1
    note = [f"Daily Brief Lite untuk {b.date_label(day)} sudah selesai. PDF-nya {pages} halaman, mencakup {len(iss)} isu.",
            (f"Isu baru dibanding edisi {ctx['prev']}: {_names(new)}." if new else
             f"Tidak ada isu baru dibanding edisi {ctx['prev']}.")
            + f" Level: Siaga {lv['Siaga']}, Waspada {lv['Waspada']}, Pantau {lv['Pantau']} (Pantau = VM di bawah 55)."]
    caveats = []
    if ctx["fallback"]:
        caveats.append("PRS (reaksi publik dari komentar warga) belum terhubung: Siaga sementara memakai porsi judul "
                       "berita kontra, dan peta kuadran memakai sikap judul berita.")
    sent = next(p for p in data["pages"] if p["type"] == "lite_sentimen")["subjects"]
    caveats += [f"Sentimen {name} hanya dari {b.fmt(s['n'], 0)} berita (sampel kecil)." if s["n"] else
                f"Belum ada berita berlabel yang menyebut {name}." for name, s in zip(("Presiden", "Bakom"), sent) if s["small"]]
    if not ctx["posts"]:
        caveats.append("Belum ada unggahan media sosial terpetakan dalam 24 jam.")
    if caveats:
        note.append("Catatan: " + " ".join(caveats))
    note.append("Ringkasan WA di bawah.")

    out = [f"Daily Brief Lite Bakom – {b.date_label(day)} ({len(iss)} isu pemerintah)", f"Data per {ctx['as_of']}"]
    for name in LEVELS:
        group = [i for i in iss if i["level"] == name]
        if not group:
            continue
        if name == "Pantau":
            out += ["", name, ", ".join(f"{i['label']} {_vm(i)}" + (f" ({_prs(i)})" if i["prs"] is not None else "")
                                        for i in group) + "."]
            out += [f"{i['label']}: {_reaction_text(i)} — tetap dipantau agar tidak naik." for i in group
                    if (_reaction(i) or 0) <= STRONG_KONTRA]
            continue
        lines = [f"{i['label']}: {_vm_line(i, k == 0)}. {_fact(i)}" for k, i in enumerate(group[:4])]
        if group[4:]:
            lines.append("Lainnya: " + ", ".join(f"{i['label']} {_vm(i)}" for i in group[4:]) + ".")
        out += ["", name + ("" if name == "Siaga" else " (teratas)" if group[4:] else ""), *lines]
    out += ["", "Persepsi"]
    for name, s in zip(("Presiden", "Bakom"), sent):
        out.append(f"{name}: " + (f"{b.fmt(s['pos'])}% positif, {b.fmt(s['neg'])}% negatif di berita daring "
                                  f"({b.fmt(s['n'], 0)} berita)" if s["n"] else "belum ada berita berlabel")
                   + (" (sampel kecil, indikatif)." if s["small"] and s["n"] else "."))
    arahan = data["pages"][0]["arahan"]["items"]
    if arahan:
        out += ["", "Arahan utama", *[f"{a['when']}: {a['text']}" for a in arahan[:5]]]
    return "\n".join(note) + "\n\n" + "\n".join(out)

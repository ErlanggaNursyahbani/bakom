"""Media Summary v2 (26 Okt 2026 reference): fixture = contract for the DB builder; shared page types keep the 20 Okt look."""
import json
from pathlib import Path

from bakom_pipeline.reports import render, writer

FIX = Path(__file__).parent / "fixtures" / "reports"
DATA = json.loads((FIX / "media_v2_26okt.json").read_text(encoding="utf-8"))
REFERENCE_ORDER = (["ringkasan_eksekutif", "peta_sentimen", "analisis_klaster"] + ["berita_kunci"] * 5
                   + ["linimasa_7hari", "linimasa_per_klaster", "peta_tokoh", "tokoh_rincian", "peta_tokoh", "tokoh_bulanan",
                      "tokoh_mingguan", "tokoh_klaster", "tokoh_profil", "tokoh_profil", "tokoh_arahan", "tokoh_pts",
                      "peta_kanal_media", "kanal_media_rincian", "medsos_skor", "medsos_lanjutan", "analisis_tambahan",
                      "rekomendasi", "rekomendasi", "sumber_tautan", "sumber_tautan", "sumber_kredit"])


def test_fixture_follows_reference_order():
    assert [p["type"] for p in DATA["pages"]] == REFERENCE_ORDER
    assert [p["ref_page"] for p in DATA["pages"]] == list(range(2, 32))


def test_renders_31_pages_with_mas_and_prs():
    html = render.render_html("media_v2", DATA)
    assert html.count('<section class="page') == 31
    assert "Media Summary - Halaman 31 dari 31" in html
    assert "Score Narasi Positif" not in html  # v2 speaks MAS / PRS / PTS throughout
    assert "src=\"http" not in html


def test_reference_text_fits_the_writer_limits():
    f = writer.fields(DATA)
    assert len(f) > 100
    assert [k for k, v in f.items() if len(v["asli"]) > v["maks"]] == []


def test_20okt_media_summary_still_uses_its_own_score():
    old = json.loads((FIX / "media_20okt.json").read_text(encoding="utf-8"))
    assert "Score Narasi Positif" in render.render_html("media", old)


# ---------------------------------------------------------------------------- DB builder (build_media_v2), no DB

import copy
import re
from datetime import datetime

from bakom_pipeline.config import WIB
from bakom_pipeline.reports import build_common as b
from bakom_pipeline.reports import build_media_v2 as v2


class FakeCon:
    def __init__(self, rows):
        self.rows = rows

    def execute(self, *_):
        return self

    def fetchall(self):
        return self.rows


OFFICIALS = b.officials(FakeCon([
    {"slug": "q", "name": "Muhammad Qodari", "position": "Kepala Bakom (27 Apr–2 Okt 2026)", "institution_abbr": "Bakom"},
    {"slug": "s", "name": "Syahganda Nainggolan", "position": "Kepala Bakom", "institution_abbr": "Bakom"},
    {"slug": "d", "name": "Puan Maharani", "position": "Ketua DPR RI", "institution_abbr": "DPR"}]))


def test_jabatan_joins_successive_holders_and_names_translate_to_postgres():
    assert v2.jabatan_of("Kepala Bakom (27 Apr–2 Okt 2026)") == "Kepala Bakom"
    assert [o["slug"] for o in v2._gov(OFFICIALS)] == ["q", "s"]  # DPR is not a government official here
    rx = re.compile(r"(?<!\w)(?:Prabowo\s+Subianto|K\.\s+Shanmugam|Prabowo)(?!\w)")
    assert v2.variants(rx) == ["Prabowo Subianto", "K. Shanmugam", "Prabowo"]
    assert v2.pg_regex(rx) == r"\m(?:Prabowo\s+Subianto|K\.\s+Shanmugam|Prabowo)\M"
    s = next(o for o in OFFICIALS if o["slug"] == "s")
    assert v2.variants(s["pattern"]) == ["Kepala Badan Komunikasi Pemerintah", "Syahganda Nainggolan", "Kepala Bakom",
                                         "Nainggolan", "Syahganda"]  # titles of the current holder only, guards dropped
    assert "Kepala Bakom" not in v2.variants(next(o for o in OFFICIALS if o["slug"] == "q")["pattern"])  # former


def test_sql_blanks_guarded_titles_without_lookbehinds():
    off = b.officials(FakeCon([
        {"slug": "z", "name": "Zulkifli Hasan", "position": "Menko Pangan", "institution_abbr": "Kemenko Pangan"},
        {"slug": "h", "name": "Hanif Faisol Nurofiq", "position": "Wakil Menko Pangan", "institution_abbr": "Kemenko Pangan"}]))
    _, p = v2._sql(off, off, datetime(2026, 7, 1, tzinfo=WIB), datetime(2026, 10, 1, tzinfo=WIB), {})
    assert "(?<!" not in p["anypat"] + p["blank"]  # Postgres lookbehinds are slow
    py = lambda pg: re.compile(pg.replace(r"\m", r"(?<!\w)").replace(r"\M", r"(?!\w)"))
    blank = lambda t: " ".join(py(p["blank"]).sub(" ", t).split())
    assert blank("mantan Menko Pangan bicara") == "bicara"
    assert blank("Wakil Menko Pangan bicara") == "Wakil Menko Pangan bicara"  # a title itself
    assert blank("Menko Pangan Zulkifli Hasan bicara") == "Menko Pangan bicara"


def _agg(wk, mo, cluster, n, num, den, ns=None):
    return {"part": "agg", "jabatan": "Kepala Bakom", "wk": wk, "mo": mo, "cluster": cluster, "n": n, "ns": n if ns is None else ns,
            "npos": n, "nneg": 0, "num": num, "den": den}


def test_series_buckets_weeks_months_and_mas_from_sql_sums():
    t = datetime(2026, 10, 25, 9, tzinfo=WIB)
    rows = [_agg(0, 0, "karhutla-bencana", 8, 0.4, 0.8), _agg(1, 0, "isu-lain", 2, -0.1, 0.1),
            {"part": "pick", "jabatan": "Kepala Bakom", "wk": 0, "mo": 0, "cluster": "isu-lain", "title": "Judul", "outlet": "X",
             "published_at": t, "stance": -0.5, "picks": ["wk_lo", "mo_lo", "all_lo"]},
            {"part": "klaster", "jabatan": None, "wk": None, "mo": 0, "cluster": "karhutla-bencana", "n": 5, "ns": 5,
             "num": 0.3, "den": 0.6},
            {"part": "first", "published_at": t}]
    out = v2.series(rows, OFFICIALS, {"karhutla-bencana": "Karhutla & Bencana", "isu-lain": "Isu lain"})
    (k,) = out["tokoh"]
    assert k["holder"] == "Muhammad Qodari → Syahganda Nainggolan" and k["photo"] == "Syahganda Nainggolan"
    assert [w["mas"] for w in k["weeks"]] == [None] * 11 + [-100, 50]  # oldest first; no data = None, never 0
    assert [m["mas"] for m in k["months"]] == [None, None, round(100 * 0.3 / 0.9, 1)]
    assert k["weeks"][11]["ind"] and not k["weeks"][12]["ind"] and not k["months"][2]["ind"]  # 2 < 3 a week; 10 a month is enough
    assert [x["name"] for x in k["klaster_all"]] == ["Karhutla & Bencana", "Isu lain"]
    assert k["picks"][("wk", 12)]["title"] == "Judul" and ("all_lo", None) in k["picks"]
    assert out["klaster"] == {"karhutla-bencana": 50} and out["first"] == t


def test_templates_show_pending_for_missing_prs_pts_and_months():
    data = copy.deepcopy(DATA)
    pages = {p["type"]: p for p in data["pages"]}
    r = pages["tokoh_bulanan"]["rows"][0]
    r.update(m1=None, m2=None)
    r.pop("delta", None)
    pages["tokoh_mingguan"]["panels"][0]["points"][0] = {"v": None}
    pages["tokoh_klaster"]["rows"][0]["months"][0] = []
    pages["tokoh_pts"]["rows"][0]["values"] = [[5.0, False]] + [[None, False]] * 5
    pages["medsos_skor"]["rows"][0]["prs"] = None
    pages["medsos_skor"]["viral"]["value"] = None
    pages["medsos_skor"]["posts"][0]["vm"] = None
    pages["medsos_lanjutan"]["rows"][0]["vm"] = None
    html = render.render_html("media_v2", data)
    assert html.count('<section class="page') == 31 and "None" not in html


# ---------------------------------------------------------------------------- 26 Okt alignment: issues, deltas, guards

from collections import Counter
from datetime import date, timedelta

from bakom_pipeline.reports import build_media as bm
from bakom_pipeline.reports import clusters as cl
from bakom_pipeline.reports import scores

META = {"mbg": {"key": "mbg", "name": "MBG", "short": "MBG", "responsible_kl": ["BGN"]},
        "karhutla": {"key": "karhutla", "name": "Karhutla", "short": "Karhutla", "responsible_kl": []},
        "korupsi-hukum": {"key": "korupsi-hukum", "name": "Korupsi & Penegakan Hukum", "short": "Korupsi",
                          "responsible_kl": []}}


def _art(issue, stance, n=1, outlet="Kompas", day=date(2026, 10, 25)):
    t = datetime.combine(day, datetime.min.time(), WIB) + timedelta(hours=9)
    return [{"title": f"Judul {issue} {stance} {i}", "outlet": outlet, "url": None, "lang": "id", "stance": stance,
             "sentiment": None, "issue_key": issue, "snippet": "", "published_at": t} for i in range(n)]


def _ctx(rows, prev=()):
    for a in [*rows, *prev]:
        a["cluster"] = v2._issue(META, a["issue_key"])
        a["sentiment"] = v2.LABEL_SENT.get(scores.label(a))
    ctx = {"rows": rows, "prev": list(prev), "clusters": bm._clusters(rows, "media", META), "new_issues": set(),
           "hours": 48, "window": "24 Okt 07.00 – 26 Okt 07.00 WIB", "day": date(2026, 10, 26), "meta": META}
    prev_by = b.by(list(prev), lambda a: a["cluster"]["key"])
    for c in ctx["clusters"]:
        c["mas"], c["prev_mas"] = scores.mas(c["rows"]), scores.mas(prev_by.get(c["key"], []))
        c["prev_n"] = len(prev_by.get(c["key"], []))
    ctx["mas"], ctx["prev_mas"] = scores.mas(rows), scores.mas(list(prev))
    return ctx


def test_issues_come_from_the_issues_table_and_the_rest_is_isu_lain():
    assert v2._issue(META, "mbg")["name"] == "MBG"
    assert v2._issue(META, "inactive-or-unknown") is cl.ISU_LAIN and v2._issue(META, None) is cl.ISU_LAIN
    p = {}
    assert "issue_key = any(%(iss)s::text[])" in v2._cluster_case(p, META) and p["iss"] == sorted(META)


def test_issue_mas_follows_its_own_bars():
    """Korupsi with 36% kontra and 13% pro headlines must not score a positive MAS (the 26 Okt contradiction)."""
    rows = (_art("korupsi-hukum", -0.5, 36) + _art("korupsi-hukum", 0, 51) + _art("korupsi-hukum", 0.5, 13, "Antara"))
    (c,) = _ctx(rows)["clusters"]
    assert c["shares"]["neg"] == 36.0 and c["shares"]["pos"] == 13.0 and c["mas"] < 0


def test_delta_against_the_previous_edition():
    assert v2._delta(7.8, 10.6) == "turun dari +10,6 di edisi sebelumnya"
    assert v2._delta(-3.0, -12.5) == "naik dari −12,5 di edisi sebelumnya"
    assert v2._delta(5.0, None) == "" and v2._delta(None, 5.0) == ""


def test_rekomendasi_carries_every_arahan_issue():
    rows = (_art("mbg", 0.5, 300) + _art("karhutla", 0.5, 200)
            + _art("korupsi-hukum", -1, 9) + _art("korupsi-hukum", 0, 3))  # small but the most kontra
    ctx = _ctx(rows)
    arahan = {c["label"] for c in v2._arahan(ctx)}
    cards = {c["cluster"] for p in v2._rekomendasi(ctx) for c in p["cards"]}
    assert "Korupsi & Penegakan Hukum" in arahan and arahan <= cards


def test_few_headline_day_is_not_called_lowest():
    day = date(2026, 10, 26)
    rows = [a for k in range(7) for a in _art("mbg", 0.5, 100, day=day - timedelta(days=7 - k))]
    rows += _art("mbg", -1, 5, day=day)  # the closing morning: 5 kontra headlines
    for a in rows:
        a["cluster"], a["sentiment"] = v2._issue(META, "mbg"), "positif" if a["stance"] > 0 else "negatif"
    ctx = {"every": rows, "days": b.day_range(day, 8), "day": day}
    days = v2._days(ctx)
    assert days[-1]["few"] and days[-1]["mas"] == -100.0 and not any(x["few"] for x in days[:-1])
    page = v2._linimasa({**ctx, "rows": rows})
    assert "terendah pada 26 Okt" not in page["header"]["title"] and "26 Okt: kurang dari" in page["note"]


def test_panel_grid_fills_the_page_by_count():
    assert v2._grid(6)[0] == 3 and v2._grid(16)[0] == 4
    h12, h20 = v2._grid(12)[1], v2._grid(20)[1]
    assert h12 > h20 and 4 * h20 * 124 / 150 < v2.GRID_H  # 5 rows of 4 still fit


def test_distinct_words_drop_what_every_day_carries():
    base = Counter({"tahun": 900, "prabowo": 800, "rumah": 5})
    mine = ["Program 3 Juta Rumah tahun ini Prabowo"] * 4 + ["Rumah MBR tahun depan Prabowo"] * 3
    words = [r["word"] for r in v2.distinct_words(mine, ["Kritik MBG"], base, 1000)]
    assert words[0] == "rumah" and "tahun" not in words and "prabowo" not in words


def test_social_accounts_and_big_numbers():
    assert v2._abbr(1_600_000) == "1.600,0 rb" and v2._abbr(96_800) == "96,8 rb" and v2._abbr(6075) == "6.075"
    assert v2._account({"author_handle": "Spotlight Wave", "platform": "tiktok"}) == "Spotlight Wave"
    assert v2._account({"url": "https://www.tiktok.com/@mudabersuara/video/1", "platform": "tiktok"}) == "@mudabersuara"
    assert v2._account({"url": "https://www.threads.net/t/De5", "platform": "threads"}) == "akun Threads"


def test_summary_has_inti_isu_baru_and_arahan():
    rows = _art("mbg", 0.5, 30) + _art("karhutla", -0.5, 20)
    ctx = _ctx(rows, prev=_art("mbg", 0.5, 10) + _art("mbg", -1, 10))
    data = {"date_label": "Senin, 26 Oktober 2026", "data_as_of": "26 Okt 2026, 07.00 WIB",
            "pages": [{"arahan": {"items": [{"lead": "≤ 24 jam", "text": "Karhutla: siapkan data."}]}}]}
    text = v2._summary(ctx, data)
    assert text.startswith("MEDIA SUMMARY BAKOM RI — Senin, 26 Oktober 2026")
    assert "MAS (Media Agenda Score) +20,0, naik dari ±0,0 di edisi sebelumnya." in text
    assert "Paling kontra: Karhutla −100,0" in text and "• Karhutla: 20 judul" in text  # no karhutla before: new
    assert text.endswith("• ≤ 24 jam: Karhutla: siapkan data.")


def _lit(comments):
    """_ctx plus what attach() reads, then attach(): the PRS of the edition from these comments (None = no data)."""
    import re

    rows = _art("mbg", 0.5, 30) + _art("karhutla", -0.5, 20)
    ctx = _ctx(rows)
    end = datetime(2026, 10, 26, 7, tzinfo=WIB)
    cell = lambda mas, npos, nneg, ns: {"mas": mas, "ind": False, "n": ns, "ns": ns, "npos": npos, "nneg": nneg}
    tokoh = {"jabatan": "Menkes", "holders": [{"slug": "bgs", "pattern": re.compile(r"\bMenkes\b")}],
             "all": cell(10.0, 6, 4, 20), "months": [cell(None, 0, 0, 0), cell(20.0, 3, 1, 8), cell(0.0, 3, 3, 12)]}
    ctx.update(start=end - timedelta(hours=48), end=end, posts=[], posts_7d=[], snapshots=[],
               t3={"tokoh": [tokoh], "span": "28 Jul – 26 Okt 2026", "month_spans": ["Bulan 1", "Bulan 2", "Bulan 3"],
                   "first_label": "1 Okt 2026"})
    v2.attach(ctx, comments)
    return ctx


def _cm(i, cls, issue, text="komentar warga", likes=0, post_text="unggahan", hours=5):
    return {"id": i, "post_id": i % 3 if post_text == "unggahan" else 100 + i, "text": text, "likes": likes, "issue_key": issue,
            "stance": {"P": 0.7, "K": -0.7, "N": 0.0}[cls], "provenance": {"label": {"class": cls}},
            "post_text": post_text, "published_at": datetime(2026, 10, 26, 7, tzinfo=WIB) - timedelta(hours=hours)}


def test_without_comments_prs_cells_stay_pending():
    ctx = _lit(None)
    assert ctx["prs"] is None and all(c["reaction"] is None for c in ctx["clusters"])
    page = v2._peta_sentimen(ctx)
    assert all(r["prs"] is None for r in page["chart"]["rows"]) and "PRS belum terhubung" in page["header"]["title"]
    assert v2._medsos_lanjutan(ctx)["comments"] == []
    assert v2._pts(ctx["t3"], ctx["t3"]["tokoh"])["rows"][0]["values"][1] == [None, False]


def test_labelled_comments_light_up_issue_prs_top_comments_and_tokoh_pts():
    comments = ([_cm(i, "K", "karhutla", f"gubernur nya mana {i}", likes=i) for i in range(10)]
                + [_cm(20 + i, "P", "mbg", "anak saya senang", likes=1) for i in range(4)]
                + [_cm(40 + i, "K", "mbg", "Menkes harus tanggung jawab", post_text="Menkes soal MBG", hours=24 * 40)
                   for i in range(3)])  # a month back: Peta Tokoh only
    ctx = _lit(comments)
    assert ctx["prs"]["n_comments"] == 14  # the focus window
    sc = {r["label"]: r for r in v2._peta_sentimen(ctx)["chart"]["rows"]}
    exp = scores.prs(comments[:10], [], [a for a in ctx["rows"] if a["issue_key"] == "karhutla"], have={"C", "H"})
    assert sc["Karhutla"]["prs"] == exp["value"] == -100.0 and sc["Karhutla"]["prs_indicative"]
    assert sc["MBG"]["prs"] == 100.0
    skor = v2._medsos_skor(ctx)
    assert "negatif di 1 dari 2 isu" in skor["header"]["title"] and skor["rows"][0]["prs"] is not None
    lanj = v2._medsos_lanjutan(ctx)
    assert lanj["comments"][0] == {"tag": "Karhutla", "text": "gubernur nya mana 9", "likes": "9 suka"}
    assert "belum terhubung" not in lanj["header"]["title"]
    pts = v2._pts(ctx["t3"], ctx["t3"]["tokoh"])
    mas, prs, pts3, m1, m2, m3 = pts["rows"][0]["values"]
    assert mas == [10.0, False] and m3[0] is not None
    r = ctx["t3"]["tokoh"][0]["reaction"]
    assert prs == [r["all"]["value"], True] and r["all"]["n_comments"] == 3 and pts3[0] is not None
    assert m1 == [None, False] and m2[0] is not None  # no MAS in month 1: PTS —
    assert "½ MAS + ½ PRS" in pts["reading_note"] and "belum" not in pts["header"]["title"]
    data = {"date_label": "Senin, 26 Oktober 2026", "data_as_of": "26 Okt 2026, 07.00 WIB",
            "pages": [{"arahan": {"items": []}}]}
    assert "PRS (Public Reaction Score) " in v2._summary(ctx, data) and "belum dihimpun" not in v2._summary(ctx, data)

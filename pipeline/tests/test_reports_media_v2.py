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

import copy  # noqa: E402
import re  # noqa: E402
from datetime import datetime  # noqa: E402

from bakom_pipeline.config import WIB  # noqa: E402
from bakom_pipeline.reports import build_common as b  # noqa: E402
from bakom_pipeline.reports import build_media_v2 as v2  # noqa: E402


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
    assert [m["mas"] for m in k["months"]] == [None, None, round(100 * 0.3 / 0.9)]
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

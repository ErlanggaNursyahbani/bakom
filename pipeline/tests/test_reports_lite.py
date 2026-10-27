"""Daily Brief Lite (26 Okt 2026 reference): the fixture is the contract between the templates and the DB builder."""
import copy
import json
from pathlib import Path

from bakom_pipeline.reports import render

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "reports" / "daily_lite_26okt.json").read_text(encoding="utf-8"))
# Page order of Daily_Brief_Bakom_26Okt2026_Lite_v2.pdf after the cover.
REFERENCE_ORDER = (["lite_ringkasan", "lite_media", "lite_viral_meter", "lite_kuadran", "lite_sentimen"]
                   + ["lite_tabel_isu"] * 3 + ["lite_tabel_ringkas"] + ["lite_isu_kritis"] * 8)


def test_filename():
    assert render.filename("daily_lite", "2026-10-26") == "Daily_Brief_Bakom_26Okt2026_Lite.pdf"


def test_fixture_follows_reference_order():
    assert [p["type"] for p in FIXTURE["pages"]] == REFERENCE_ORDER


def test_render_is_landscape_and_self_contained():
    html = render.render_html("daily_lite", FIXTURE)
    assert html.count('<section class="page') == 18
    assert "size: A4 landscape" in html
    assert "BAKOM RI · Kedeputian I · Daily Brief Lite · Halaman 18" in html
    assert "Data per 26 Okt 2026, 06.15 WIB" in html
    assert "src=\"http" not in html and "url(http" not in html
    assert "PRS (Public Reaction Score): −100 kontra" in html  # quadrant on PRS
    assert "belum terhubung" not in html


def test_without_comment_data_falls_back_to_mas():
    """Apify off or out of credits: no PRS anywhere, the quadrant runs on MAS with a note, PRS cells say so."""
    data = copy.deepcopy(FIXTURE)
    for page in data["pages"]:
        if page["type"] == "lite_kuadran":
            page["axis"] = "mas"
        for item in [page, *page.get("rows", [])]:
            if "prs" in item:
                item["prs"] = None
    html = render.render_html("daily_lite", data)
    assert "MAS (Media Agenda Score): −100 kontra" in html
    assert "data komentar warga untuk PRS belum tersedia" in html
    assert html.count('title="PRS belum terhubung">—') == 10 + 9  # Siaga & Waspada rows, ringkas rows
    assert html.count(">belum terhubung<") == 8  # isu kritis headers


def test_reference_text_fits_the_writer_limits():
    """Every narrative field of the reference fits its length limit, so a rewrite of the same size is kept."""
    from bakom_pipeline.reports import writer

    f = writer.fields(FIXTURE)
    assert len(f) > 100
    assert [k for k, v in f.items() if len(v["asli"]) > v["maks"]] == []

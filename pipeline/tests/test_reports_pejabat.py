"""Peta Pernyataan Pejabat (26 Okt 2026 reference, 16:9): fixture = contract for the DB builder."""
import copy
import json
from pathlib import Path

from bakom_pipeline.reports import render, writer

DATA = json.loads((Path(__file__).parent / "fixtures" / "reports" / "pejabat_karhutla_26okt.json").read_text(encoding="utf-8"))
REFERENCE_ORDER = (["pj_ringkasan", "pj_perubahan", "pj_vm", "pj_kuadran", "pj_posisi", "pj_daftar"] + ["pj_pernyataan"] * 6
                   + ["pj_komentar", "pj_respons", "pj_komentar", "pj_respons", "pj_klaster", "pj_angka", "pj_divider",
                      "pj_mas", "pj_pts", "pj_arahan", "pj_sumber"])


def test_filename_names_the_issue():
    assert render.filename("pejabat", "2026-10-26", "karhutla") == "Peta_Pernyataan_Pejabat_Karhutla_26Okt2026.pdf"


def test_fixture_follows_reference_order():
    assert [p["type"] for p in DATA["pages"]] == REFERENCE_ORDER
    assert sum(len(p["cards"]) for p in DATA["pages"] if p["type"] == "pj_pernyataan") == 12


def test_renders_24_slides_at_16_9():
    html = render.render_html("pejabat", DATA)
    assert html.count('<section class="page') == 24
    assert "size: 960pt 540pt" in html
    assert "Terbatas - Halaman 24 dari 24" in html
    assert "src=\"http" not in html


def test_statement_card_uses_a_screenshot_when_the_builder_has_one():
    data = copy.deepcopy(DATA)
    data["pages"][6]["cards"][0]["screenshot"] = "data:image/png;base64,AAAA"
    html = render.render_html("pejabat", data)
    assert 'src="data:image/png;base64,AAAA"' in html
    assert html.count('class="crop"') == 11  # the other cards keep the text crop


def test_reference_text_fits_the_writer_limits():
    f = writer.fields(DATA)
    assert len(f) > 80
    assert [k for k, v in f.items() if len(v["asli"]) > v["maks"]] == []

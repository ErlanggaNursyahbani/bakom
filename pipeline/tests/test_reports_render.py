import json
from pathlib import Path

import pytest

from bakom_pipeline.reports import render

DEMO = json.loads((Path(__file__).parent / "fixtures" / "report_demo.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize(("kind", "day", "name"), [
    ("daily", "2026-10-20", "Daily_Brief_Bakom_20Okt2026.pdf"),
    ("media", "2026-10-20", "Media_Summary_Bakom_20Okt2026.pdf"),
    ("mbg", "2026-10-20", "Media_Summary_MBG_Bakom_20Okt2026.pdf"),
    ("daily", "2026-08-05", "Daily_Brief_Bakom_5Agu2026.pdf"),
    ("daily", "2026-05-31", "Daily_Brief_Bakom_31Mei2026.pdf"),
])
def test_filename(kind, day, name):
    assert render.filename(kind, day) == name


def test_render_demo_is_self_contained():
    html = render.render_html("daily", DEMO)
    assert html.count('<section class="page') == 3  # cover + 2 pages
    assert "BAKOM RI - Kedeputian I - Daily Brief - Halaman 3" in html
    assert "Data per 20 Okt 2026, 07.30 WIB" in html
    assert "data:font/ttf;base64," in html and "data:image/png;base64," in html
    assert "src=\"http" not in html and "url(http" not in html
    assert "accent-gold" in html


def test_footer_per_kind():
    mbg = render.render_html("mbg", DEMO)
    assert "BAKOM RI · Media Summary MBG/BGN - 20.10.2026 · Halaman 2 dari 3" in mbg
    assert "accent-teal" in mbg
    assert "Media Summary - Halaman 3 dari 3" in render.render_html("media", DEMO)


def test_missing_page_template_is_a_clear_error():
    data = {**DEMO, "pages": [{"type": "tidak_ada"}]}
    with pytest.raises(ValueError, match="halaman 2.*pages/tidak_ada.html.j2"):
        render.render_html("daily", data)

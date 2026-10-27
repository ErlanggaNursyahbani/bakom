"""Analisis Topik (custom-topic policy analysis, STRAT4POLICY samples under the Bakom brand): A4 portrait pages built
from blocks. The fixture (24 Okt 2026 MSCI analysis) is the contract for the topic builder."""
import copy
import json
from pathlib import Path

from bakom_pipeline.reports import charts, render, writer

DATA = json.loads((Path(__file__).parent / "fixtures" / "reports" / "topik_msci_24okt.json").read_text(encoding="utf-8"))
BLOCKS = {"p", "bullets", "numbered", "callout", "quote", "kpis", "table", "chart", "cols", "boxes", "cards", "sources"}


def _blocks(items):
    for b in items:
        yield b
        if b["t"] == "cols":
            for col in b["columns"]:
                yield from _blocks(col)


def test_filename():
    assert render.filename("topik", "2026-10-24") == "Analisis_Topik_Bakom_24Okt2026.pdf"


def test_fixture_is_13_pages_cover_first():
    assert [p["type"] for p in DATA["pages"]] == ["t_cover"] + ["t_section"] * 12
    assert {b["t"] for p in DATA["pages"] for b in _blocks(p["blocks"])} == BLOCKS
    assert len(DATA["pages"][-1]["blocks"][-1]["items"]) == 73  # sources


def test_renders_13_a4_pages_with_cover_counted():
    html = render.render_html("topik", DATA)
    assert html.count('<section class="page') == 13
    assert "size: A4" in html
    assert "Halaman 1 dari 13" in html and "Halaman 13 dari 13" in html
    assert "src=\"http" not in html
    assert "STRAT4POLICY" not in html  # Bakom brand only


def test_rich_text_marks_bold_italic_and_sources():
    out = str(render.rich("**IHSG** turun *tajam* <b> ^1,3^"))
    assert out == '<b>IHSG</b> turun <i>tajam</i> &lt;b&gt; <sup class="ref">1,3</sup>'


def test_every_chart_kind_renders_and_empty_input_does_not_fail():
    html = render.render_html("topik", DATA)
    assert html.count("<svg") >= 12
    assert "Belum ada data" in charts.topik_chart({"kind": "lines", "x": [], "series": []}, 300)
    assert "Belum ada data" in charts.topik_chart({"kind": "radial", "network": {"groups": []}}, 300)


def test_status_chips():
    html = render.render_html("topik", DATA)
    for cls in ("st-pos", "st-neg", "st-neu", "st-gold", "st-blue"):
        assert f"chip {cls}" in html


def test_writer_walks_blocks_and_keeps_reference_text_within_limits():
    f = writer.fields(DATA)
    assert len(f) > 90
    assert [k for k, v in f.items() if len(v["asli"]) > v["maks"]] == []
    assert "pages.0.lede" in f and "pages.0.blocks.2.columns.0.0.items.0" in f
    assert not any(".rows." in k or ".caption" in k for k in f)  # tables and captions are evidence


def test_rewritten_text_lands_back_in_its_block():
    data = copy.deepcopy(DATA)
    writer._set(data, "pages.1.blocks.0.columns.0.0.text", "Teks baru")
    assert data["pages"][1]["blocks"][0]["columns"][0][0]["text"] == "Teks baru"

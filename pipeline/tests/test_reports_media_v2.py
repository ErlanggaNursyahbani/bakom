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

"""Media Summary / MBG page templates from percakapan medsos to the credits page, rendered from the 20 Okt fixtures."""
import json
from pathlib import Path

import pytest

from bakom_pipeline.reports import render

FIXTURES = Path(__file__).parent / "fixtures" / "reports"
TYPES = {"percakapan_medsos", "analisis_tambahan", "sebaran_daerah", "pangsa_suara", "rekomendasi", "sumber_tautan",
         "sumber_kredit"}


def tail_html(kind: str) -> str:
    data = json.loads((FIXTURES / f"{kind}_20okt.json").read_text())
    data["pages"] = [p for p in data["pages"] if p["type"] in TYPES]
    return render.render_html(kind, data)


@pytest.mark.parametrize("kind", ["media", "mbg"])
def test_tail_pages_render_their_data(kind):
    html = tail_html(kind)
    assert "Prioritas Tinggi" in html and "KPI:" in html
    assert "Viral Meter" in html or "VIRAL METER" in html
    assert 'href="https://' in html  # sumber_tautan links
    assert "commons.wikimedia.org/wiki/File:Prabowo_Subianto_2024_official_portrait.jpg" in html


def test_media_pangsa_suara_labels_and_frame_words():
    html = tail_html("media")
    assert "20,8% · +36" in html and "10,5% · −41" in html  # pct + signed score at the bar end
    assert ">swasembada<" in html  # kata pembingkai rows
    assert "Peta jurnalis" in html  # usulan cards


def test_mbg_sebaran_daerah_and_volume():
    html = tail_html("mbg")
    assert "Jawa Tengah" in html and "Sulawesi Selatan/Barat" in html
    assert "3,9 rb" in html and "Narasi unggahan terindeks" in html
    assert "57,2% · +62" in html

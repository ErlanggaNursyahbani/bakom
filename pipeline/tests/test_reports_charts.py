import itertools
import math
import struct
import xml.etree.ElementTree as ET

import pytest

from bakom_pipeline.reports import assets
from bakom_pipeline.reports import charts as c

SVG = "{http://www.w3.org/2000/svg}"


def parse(svg):
    root = ET.fromstring(svg)
    assert root.tag == SVG + "svg"
    assert float(root.get("width")) > 0 and float(root.get("height")) > 0
    return root


def sent(label, pos, neu, neg, **kw):
    return {"label": label, "pos": pos, "neu": neu, "neg": neg, **kw}


SAMPLES = {
    "donut": lambda: c.donut([{"value": 34.2, "color": c.POS}, {"value": 45.8, "color": c.NEU}, {"value": 20, "color": c.NEG}],
                             "+14", "Score Narasi Positif"),
    "donut_full": lambda: c.donut([{"value": 5, "color": c.POS}], "Online"),
    "share": lambda: c.hbar_stacked_sentiment([sent("Karhutla & Bencana", 15, 41, 43, cols=[{"text": "−28", "tone": "neg"}, "12,1%"]),
                                                sent("Kosong", 0, 0, 0, cols=["0", "0,0%"])], columns=["Score\nNarasi", "Porsi"]),
    "count_daily": lambda: c.hbar_stacked_sentiment([sent("MBG", 0.9, 2.5, 1.0, end="8,0%")], mode="count"),
    "count": lambda: c.hbar_count_sentiment([sent("ANTARA", 21, 36, 2, end="+46", end_tone="pos")], axis_title="Jumlah berita"),
    "diverging": lambda: c.diverging_bar([{"label": "MBG", "pro": 76, "kontra": 24}, {"label": "Danantara", "pro": None}]),
    "tiers": lambda: c.hbar_tiers([{"label": "2 Tahun", "value": 91.9}, {"label": "Karhutla", "value": 72.0}, {"label": "Saudi", "value": 51}]),
    "frame": lambda: c.frame_bars([{"label": "aman", "value": 7.5, "counter": 0.3}], title="Judul berita positif"),
    "gauge": lambda: c.gauge(91.9, caption="Viral Meter"),
    "line_multi": lambda: c.line_multi([{"name": "2 Tahun", "color": c.NAVY, "values": [90, None, 2100, 120]}],
                                       [(0, "18/10\n12.00"), (2, "19/10\n12.00")], y_title="indeks"),
    "bars_with_line": lambda: c.bars_with_line([{"label": "13 Okt", "pos": 15, "neu": 8, "neg": 5, "score": 27},
                                                {"label": "14 Okt", "pos": 0, "neu": 0, "neg": 0, "score": None}]),
    "small_multiple": lambda: c.small_multiple({"title": "MBG", "score": -16, "days": [sent("13", 1, 1, 0), sent("19", 30, 50, 25)],
                                                "annotations": [{"day": 1, "text": "Keracunan &\npencambukan"},
                                                                {"day": 1, "text": "kedua"}]}),
    "line_weekly": lambda: c.line_weekly([{"label": "20–\n29 Sep", "value": -27}, {"label": "14–\n20 Okt", "value": 40}]),
    "stacked_100": lambda: c.stacked_100_rows([{"label": "14–20 Okt", "values": [16, 24, 60]}],
                                              [{"name": "Keracunan", "color": c.NEG}, {"name": "SPPG", "color": c.TEAL},
                                               {"name": "Klaster lain", "color": c.NEU}]),
    "vbars": lambda: c.vbars([{"label": "15 Okt", "value": 3.8, "text": "3,8 rb"}, {"label": "19 Okt", "value": 3.9, "highlight": True}],
                             stack={"label": "Narasi", "pos": 69, "neu": 17, "neg": 14}, title="Volume"),
    "network": lambda: c.network([{"id": "p", "kind": "center", "label": "Prabowo Subianto", "tone": "pos", "photo": "data:image/png;base64,AA=="},
                                  {"id": "k", "kind": "cluster", "label": "Karhutla", "value": "221", "weight": 221, "tone": "neg"},
                                  {"id": "t", "kind": "tokoh", "label": "Syahganda Nainggolan", "sub": "14 berita", "tone": "neu"},
                                  {"id": "i", "kind": "institution", "label": "DPR & <Komisi IX>", "sub": "lembaga", "tone": "neg"}],
                                 [{"source": "p", "target": "k", "weight": 5, "tone": "neg"}, {"source": "t", "target": "k", "weight": 1}]),
    "scatter": lambda: c.scatter_logos([{"name": "ANTARA", "x": 75, "y": 46, "tone": "pos", "logo": "data:image/png;base64,AA=="},
                                        {"name": "Kompas.com", "x": 70, "y": -7, "tone": "neu"},
                                        {"name": "Tribunnews", "x": 70, "y": -6, "tone": "neu"}]),
}

EMPTY = {
    "donut": lambda: c.donut([], "x"), "share": lambda: c.hbar_stacked_sentiment([]), "count": lambda: c.hbar_count_sentiment([]),
    "diverging": lambda: c.diverging_bar([]), "tiers": lambda: c.hbar_tiers([]), "frame": lambda: c.frame_bars([]),
    "line_multi": lambda: c.line_multi([], []), "bars_with_line": lambda: c.bars_with_line([]),
    "small_multiple": lambda: c.small_multiple({}), "line_weekly": lambda: c.line_weekly([]),
    "stacked_100": lambda: c.stacked_100_rows([], []), "vbars": lambda: c.vbars([]),
    "network": lambda: c.network([], []), "scatter": lambda: c.scatter_logos([]),
}


@pytest.mark.parametrize("name", SAMPLES)
def test_chart_is_valid_deterministic_svg(name):
    svg = SAMPLES[name]()
    parse(svg)
    assert svg == SAMPLES[name]()  # same data, same bytes


@pytest.mark.parametrize("name", EMPTY)
def test_empty_input_renders_placeholder(name):
    assert "Belum ada data" in "".join(parse(EMPTY[name]()).itertext())


def test_text_is_escaped():
    assert "DPR &amp; &lt;Komisi IX&gt;" in SAMPLES["network"]()


def test_formatting_and_thresholds():
    assert (c.num(91.94), c.pct(19.3), c.signed(28), c.signed(-7), c.signed(0)) == ("91,9", "19,3%", "+28", "−7", "0")
    assert [c.tone(s) for s in (21, 20, -10, -11)] == ["pos", "neu", "neu", "neg"]
    assert [c.tier_of(v) for v in (72.1, 72.0, 55, 54.9)] == ["tinggi", "sedang", "sedang", "rendah"]
    assert c.initials("Syahganda Nainggolan") == "SN" and assets.initials("M. Yahya Zaini") == "MY"


def test_gauge_value_uses_tier_colour():
    assert c.RED in c.gauge(91.9) and f'fill="{c.GOLD}"' in c.gauge(60) and c.TIER_TEXT["rendah"] in c.gauge(40)


def test_network_spreads_tokoh_that_share_a_cluster():
    nodes = [{"id": "c0", "kind": "cluster", "label": "Karhutla", "value": "9", "tone": "neg"}]
    nodes += [{"id": f"t{i}", "kind": "tokoh", "label": f"Tokoh {i}", "tone": "pos"} for i in range(12)]
    edges = [{"source": f"t{i}", "target": "c0", "weight": 1} for i in range(12)]
    rings = [(float(e.get("cx")), float(e.get("cy"))) for e in parse(c.network(nodes, edges)).iter(SVG + "circle")
             if e.get("r") == "18.6"]
    assert len(rings) == 12
    assert min(math.dist(a, b) for a, b in itertools.combinations(rings, 2)) > 2 * 18.6


def test_scatter_moves_overlapping_tiles_and_marks_true_position():
    root = parse(SAMPLES["scatter"]())
    assert len([e for e in root.iter(SVG + "circle") if e.get("r") == "2.6"]) >= 1  # dot at the true position


def test_icon_helpers():
    png = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + struct.pack(">II", 180, 180)
    ico = b"\x00\x00\x01\x00\x02\x00" + bytes([16]) + b"\x00" * 15 + bytes([0]) + b"\x00" * 15  # 16 px and 256 px
    assert assets._icon_px(png) == 180 and assets._icon_px(ico) == 256 and assets._icon_px(b"<svg") is None
    page = ('<link rel="icon" href="/f32.png" sizes="32x32"><link rel="icon" sizes="192x192" href="/f192.png">'
            '<link rel="apple-touch-icon" href="https://cdn.x/apple.png"><link rel="mask-icon" href="/m.svg">')
    assert assets._icon_candidates(page, "https://x.id/a/") == [
        "https://cdn.x/apple.png", "https://x.id/f192.png", "https://x.id/f32.png", "https://x.id/favicon.ico"]


def test_registries_resolve_aliases_and_credit_only_local_files():
    assert assets.tokoh_photo("gibran") == assets.tokoh_photo("Gibran Rakabuming Raka")
    assert assets.tokoh_photo("Orang Tak Dikenal") is None
    for credit in assets.tokoh_credits(["Prabowo", "Prabowo Subianto", "Orang Tak Dikenal"]):
        assert credit["name"] == "Prabowo Subianto" and credit["license"] and credit["source"].startswith("https://commons")
    assert assets.media_logo("Kompas.com") is None  # no usable icon: text badge, as in the reference

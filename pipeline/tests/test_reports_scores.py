import re

from bakom_pipeline.reports import build_common as b
from bakom_pipeline.reports import scores


def test_media_class_by_outlet_host_and_language():
    assert scores.media_class({"outlet": "Antara"}) == "publik"
    assert scores.media_class({"outlet": "InfoPublik"}) == "publik"
    assert scores.media_class({"outlet": "Kementerian Kehutanan"}) == "pemerintah"
    assert scores.media_class({"outlet": "Tribratanews Polda Sumsel"}) == "pemerintah"
    assert scores.media_class({"outlet": "X", "url": "https://www.bnpb.go.id/berita/1"}) == "pemerintah"
    assert scores.media_class({"outlet": "Kompas"}) == "nasional"
    assert scores.media_class({"outlet": "Tribunnews"}) == "nasional"
    assert scores.media_class({"outlet": "Reuters", "lang": "en"}) == "asing"
    assert scores.media_class({"outlet": "Some Daily", "lang": "en"}) == "asing"
    assert scores.media_class({"outlet": "Radar Cirebon", "lang": "id"}) == "daerah"


def test_mas_is_pro_minus_kontra_weighted_by_media_type():
    rows = [{"outlet": "Kompas", "stance": 0.5}, {"outlet": "Radar Cirebon", "stance": -1},
            {"outlet": "Antara", "stance": 1}, {"outlet": "Detik", "stance": 0}, {"outlet": "Detik", "stance": None}]
    # (1.0 x 1 + 0.75 x -1 + 0.5 x 1 + 1.0 x 0) / (1.0 + 0.75 + 0.5 + 1.0)
    assert scores.mas(rows) == round(100 * 0.75 / 3.25, 1) == 23.1
    assert scores.mas([{"outlet": "Kompas", "stance": None}]) is None
    assert scores.mas_by(rows, key=lambda a: a["outlet"]) == {"Kompas": 100.0, "Radar Cirebon": -100.0, "Antara": 100.0,
                                                              "Detik": 0.0}


def test_mas_agrees_with_the_pro_kontra_bars():
    """The 26 Okt bug: Korupsi with 36% kontra and 13% pro scored MAS +3 (outlet-volume weights). With one label per
    headline the sign of MAS follows the bars."""
    rows = ([{"outlet": "Kompas", "stance": -0.5}] * 36 + [{"outlet": "Kompas", "stance": 0}] * 51
            + [{"outlet": "Antara", "stance": 0.5}] * 13)
    assert scores.mas(rows) < 0
    assert scores.mas([{"outlet": "Kompas", "sentiment": "negatif"}]) == -100.0  # no stance: the sentiment label


def test_weight_sql_matches_media_class():
    p = {}
    sql = scores.weight_sql(p)
    assert "%(w_gov)s" in sql and "(?:" not in p["w_gov"] and r"\b" not in p["w_gov"]
    assert re.match(p["w_gov"].replace(r"\M", r"\b"), "kementerian kehutanan")


def test_signed_formats_floats_with_one_decimal():
    assert b.signed(7.8) == "+7,8" and b.signed(-59.0) == "−59,0" and b.signed(0.0) == "±0,0" and b.signed(3) == "+3"


def test_prs_is_pending_without_comments():
    assert scores.prs() is None

from bakom_pipeline.reports import scores


def test_mas_weights_outlets_and_skips_unlabelled():
    w = {"kompas": 0.75, "detik": 0.25}
    rows = [{"outlet": "Kompas", "stance": 1}, {"outlet": "Detik", "stance": -1}, {"outlet": "Detik", "stance": None}]
    assert scores.mas(rows, w) == 50
    assert scores.mas([{"outlet": "Kompas", "stance": None}], w) is None
    assert scores.mas_by(rows, w, key=lambda a: a["outlet"]) == {"Kompas": 100, "Detik": -100}


def test_prs_is_pending_without_comments():
    assert scores.prs() is None

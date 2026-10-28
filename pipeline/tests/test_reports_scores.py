import itertools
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
    assert scores.by_issue(None, [], [{"issue_key": "a", "stance": 1}]) == {}
    assert scores.for_entities(None, [], {"x": []}) == {}
    assert scores.pts(10.0, None) is None


_IDS = itertools.count(1)


def _c(cls, post=1, likes=0, issue="a", text="komentar"):
    return {"id": next(_IDS), "post_id": post, "text": text, "likes": likes, "issue_key": issue,
            "stance": {"P": 0.8, "K": -0.8, "N": 0.0}.get(cls),
            "provenance": {"label": {"class": cls}}, "post_text": "unggahan"}


def test_prs_weights_comments_posts_headlines():
    """The MSCI reference: C −31,4 / S +3,2 / H +9,3 -> 0,6·C + 0,2·S + 0,2·H = −16,3."""
    comments = [_c("K")] * 6 + [_c("P")] * 2 + [_c("N")] * 2  # C = −40
    posts = [{"stance": 0.5, "issue_key": "a"}, {"stance": -0.4, "issue_key": "a"}, {"stance": 0.0, "issue_key": "a"}]  # S = 0
    rows = [{"stance": 1}, {"stance": 1}, {"stance": -1}, {"stance": 0}]  # H = +25
    p = scores.prs(comments, posts, rows)
    assert p["components"] == {"C": -40.0, "S": 0.0, "H": 25.0}
    assert p["value"] == round(0.6 * -40 + 0.2 * 0 + 0.2 * 25, 1) == -19.0
    assert p["n_comments"] == 10 and p["split"] == {"pro": 20.0, "netral": 20.0, "kontra": 60.0}
    assert p["comment_score"] == -40.0 and p["grade"] == "terukur"


def test_prs_reweights_a_missing_source_and_zeroes_a_missing_subject():
    comments = [_c("K")] * 4  # C = −100
    rows = [{"stance": 1}]  # H = +100; no labelled post anywhere: S leaves the formula
    assert scores.prs(comments, [], rows)["value"] == round((0.6 * -100 + 0.2 * 100) / 0.8, 1) == -50.0
    # an official nobody commented on, in an edition that has comments: C counts 0 ("mendekati 0")
    p = scores.prs([], [], rows, have={"C", "H"})
    assert p["value"] == 25.0 and p["grade"] == "judul berita saja" and p["comment_score"] is None
    assert scores.prs([], [{"stance": 1}], [], have={"C", "S", "H"})["grade"] == "unggahan saja"
    # I and B never reach prs (load_comments drops them), unlabelled neither
    assert scores.comment_class({"provenance": {}, "stance": -0.3}) == "K"
    assert scores.comment_class({"provenance": {}, "stance": None}) is None


def test_prs_indicative_below_60_percent_of_target_and_grades():
    assert scores.prs([_c("K")] * 119, target=200)["indicative"] is True
    assert scores.prs([_c("K")] * 120, target=200)["indicative"] is False
    assert scores.prs([_c("K")] * 29)["indicative"] is True  # default target 200
    official = scores.prs([_c("K")] * 30, target=scores.OFFICIAL_TARGET)
    assert official["indicative"] is False and official["grade"] == "terukur"
    assert scores.prs([_c("K")] * 30, rows=[{"stance": 1}], target=50, min_headlines=10)["indicative"] is True
    assert scores.grade(9) == "indikatif" and scores.grade(10) == "terukur" and scores.grade(0, 1) == "unggahan saja"


def test_pts_shrinks_the_prs_weight_with_thin_comments():
    """Peta Pejabat 26 Okt: Menkes (47 comments) 50% -> −16,1; Kapolri (no comments) 0% -> PTS = MAS."""
    menkes = {"value": -39.9, "n_comments": 47}
    assert scores.pts(7.6, menkes) == {"value": -16.1, "weight": 0.5, "indicative": False}
    kapolri = scores.pts(83.3, {"value": 9.4, "n_comments": 0})
    assert kapolri["value"] == 83.3 and kapolri["weight"] == 0 and kapolri["indicative"]
    assert scores.pts(None, menkes) is None
    assert round(scores.pts(61.6, {"value": -2.5, "n_comments": 16})["weight"], 2) == 0.27


def test_prs_by_issue_and_by_entity():
    import re
    comments = [_c("K", post=1, issue="a")] * 3 + [_c("P", post=2, issue="b")]
    comments[:3] = [{**c, "id": 100 + k, "post_text": "Menkes bicara asap"} for k, c in enumerate(comments[:3])]
    rows = [{"issue_key": "a", "stance": -1}, {"issue_key": "b", "stance": 1}, {"issue_key": "c", "stance": 1}]
    got = scores.by_issue(comments, [], rows)
    assert set(got) == {"a", "b", "c"} and got["a"]["n_comments"] == 3 and got["c"]["n_comments"] == 0
    assert got["c"]["value"] == round(0.2 * 100 / 0.8, 1)  # no comments on c: C counts 0
    menkes = {"slug": "bgs", "pattern": re.compile(r"\bMenkes\b")}
    other = {"slug": "x", "pattern": re.compile(r"\bKapolri\b")}
    ent = scores.for_entities(comments, [menkes, other], {"bgs": [rows[0]], "x": [rows[1]]})
    assert ent["bgs"]["n_comments"] == 3 and ent["bgs"]["components"]["C"] == -100.0
    assert ent["x"]["n_comments"] == 0 and ent["x"]["grade"] == "judul berita saja"


def test_top_comments_by_likes_capped_per_post():
    cs = [_c("K", post=1, likes=9), _c("K", post=1, likes=8), _c("K", post=1, likes=7), _c("P", post=2, likes=1)]
    assert [c["likes"] for c in scores.top_comments(cs, 3)] == [9, 8, 1]


class _Con:
    """A connection stub: answers to_regclass and the settings/comments queries."""
    def __init__(self, table, rows=()):
        self.table, self.rows, self.sql = table, list(rows), []

    def execute(self, sql, params=None):
        self.sql.append(sql)
        con = self

        class R:
            def fetchone(self):
                if "to_regclass" in sql:
                    return {"t": "social_comments" if con.table else None}
                return None

            def __iter__(self):
                return iter(con.rows if "social_comments" in sql else [])
        return R()


def test_load_comments_none_without_table_or_labels(monkeypatch):
    from datetime import datetime
    t = datetime(2026, 10, 26)
    assert scores.load_comments(_Con(False), t, t) is None
    assert scores.load_comments(_Con(True, [{**_c("I")}, {**_c(None), "provenance": {}}]), t, t) is None
    con = _Con(True, [_c("K", post=1, likes=1), _c("P", post=1, likes=2), _c("B", post=2)])
    monkeypatch.setattr(scores, "_clean", lambda rows, per_post, per_account: rows[:2])  # comment_clean stub
    assert [c["provenance"]["label"]["class"] for c in scores.load_comments(con, t, t)] == ["K", "P"]
    assert sum("from social_comments" in q for q in con.sql) == 1  # one query per report


def test_clean_fallback_caps_per_post_and_account(monkeypatch):
    import sys

    import bakom_pipeline
    monkeypatch.setitem(sys.modules, "bakom_pipeline.comment_clean", None)  # not installed: ImportError
    monkeypatch.delattr(bakom_pipeline, "comment_clean", raising=False)
    rows = [{"post_id": 1, "author_hash": "a", "likes": 3}, {"post_id": 1, "author_hash": "a", "likes": 2},
            {"post_id": 1, "author_hash": "b", "likes": 1}, {"post_id": 2, "author_hash": "a", "likes": 0}]
    kept = scores._clean(rows, per_post=2, per_account=1)
    assert [(r["post_id"], r["author_hash"], r["likes"]) for r in kept] == [(1, "a", 3), (1, "b", 1)]


def test_clean_uses_comment_clean_when_present(monkeypatch):
    import sys
    import types
    fake = types.ModuleType("bakom_pipeline.comment_clean")
    fake.clean = lambda rows, per_post, per_account: rows[-1:]
    monkeypatch.setitem(sys.modules, "bakom_pipeline.comment_clean", fake)
    import bakom_pipeline
    monkeypatch.setattr(bakom_pipeline, "comment_clean", fake, raising=False)
    assert scores._clean([{"post_id": 1}, {"post_id": 2}], 20, 3) == [{"post_id": 2}]

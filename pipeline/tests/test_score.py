from datetime import UTC, datetime, timedelta

import pytest

from bakom_pipeline import score

CFG = score.DEFAULT_CFG
CAL = score.DEFAULT_CAL


def test_shared_vectors_match_web(fixture_json):
    """web/test/viral.test.ts checks the same file, so pipeline and web compute the same VM."""
    v = fixture_json("vm_vectors.json")
    assert v["calibration"] == CAL
    for c in v["logScale"]:
        assert score.log_scale(c["x"], c["top"]) == pytest.approx(c["expected"], abs=1e-9)
    for c in v["viralIndex"]:
        assert score.viral_index(c["values"], c["tops"]) == pytest.approx(c["expected"], abs=1e-9)
    for c in v["momentum"]:
        assert score.momentum(c["cur"], c["prev"]) == pytest.approx(c["expected"], abs=1e-9)
    for c in v["momentumOf"]:
        assert list(score.momentum_of(tuple(c["posts"]), tuple(c["articles"]), c["min"])) == c["expected"]
    for c in v["vm"]:
        assert score.compute_vm(c["viral"], c["momentum"], c["bonus"], CAL) == c["expected"]
    for c in v["estimate"]:
        assert score.estimate_vm(c["articles"], c["top"]) == c["expected"]


def test_reference_formula():
    # STRAT4POLICY MSCI: "Indeks 73,4 · momentum 51,5" -> Viral 64,7 (64,64 from the rounded inputs)
    assert score.compute_vm(73.4, 51.5, 0, CAL) == 64.6
    assert score.compute_vm(0, 50, 0, CAL) == 20.0
    assert score.compute_vm(100, 100, 5, CAL) == 100.0
    # Lutfi: "Momentum kini 17,1 (rasio 6 jam 0,40)" = 50 + 25 log2 0,40
    assert score.momentum(39, 99) == pytest.approx(17.0, abs=0.1)
    assert score.momentum(196, 28) == 100  # BPJS: 196 posts vs 28 yesterday
    assert score.momentum(0, 3) == 0  # a quarter


def test_formula_is_the_reference_sentence():
    assert score.formula(CAL) == (
        "Viral Meter = 60% indeks viralitas (berita 24 jam, unggahan 24 jam, interaksi video 48 jam; skala log) + "
        "40% momentum (unggahan 6 jam terakhir vs periode sama kemarin) + 5 poin bila ada pemicu terjadwal")


def test_log_scale_against_the_board():
    assert score.log_scale(0, 100) == 0 and score.log_scale(5, 0) == 0
    assert score.log_scale(100, 100) == pytest.approx(100)
    assert score.log_scale(9, 99) == pytest.approx(50)  # ln 10 / ln 100
    tops = {"articles": 100, "posts": 0, "video": 99}
    # posts are left out (no issue has any); video 0 counts as 0
    assert score.viral_index({"articles": 100, "posts": 0, "video": 0}, tops) == pytest.approx(50)
    assert score.viral_index({}, {"articles": 0, "posts": 0, "video": 0}) == 0


def test_momentum_falls_back_from_posts_to_articles_to_neutral():
    assert score.momentum_of((30, 10), (1, 1), 10)[1:] == ("posts", 30, 10)
    assert score.momentum_of((3, 1), (12, 3), 10)[1:] == ("articles", 12, 3)
    assert score.momentum_of((3, 1), (2, 3), 10) == (50.0, "none", 3, 1)


def test_load_cal_ignores_the_old_fitted_shape():
    old = {"base": 17.7, "span": 82.4, "wViral": 0.5, "wArticles": 0.5, "historyDays": 30}
    assert score.load_cal(old) == CAL and score.load_cal(None) == CAL
    assert score.load_cal({**CAL, "wViral": 0.7})["wViral"] == 0.7


def test_scheduled_trigger_window():
    cal = {**CAL, "triggers": [{"issue": "demo", "from": "2026-10-27", "to": "2026-10-28", "label": "Aksi 28 Okt"},
                               {"issue": "kabinet", "from": "2026-10-26"}]}
    assert score.scheduled_trigger("demo", "2026-10-28", cal) == "Aksi 28 Okt"
    assert score.scheduled_trigger("demo", "2026-10-26", cal) is None
    assert score.scheduled_trigger("kabinet", "2026-10-26", cal) == "Pemicu terjadwal"
    assert score.scheduled_trigger("kabinet", "2026-10-27", cal) is None


@pytest.mark.parametrize("vm, tier", [(55, "grey"), (55.1, "gold"), (72, "gold"), (72.1, "red")])
def test_tier_parity_with_viral_ts(vm, tier):
    assert score.tier_of(vm, CFG) == tier


@pytest.mark.parametrize("vm, kontra, level", [
    (72.1, 60, "siaga"), (60, 50, "siaga"), (59.9, 90, "waspada"), (80, 49, "waspada"), (80, None, None),
])
def test_level_parity_with_viral_ts(vm, kontra, level):
    assert score.level_of(vm, kontra, CFG) == level


def _stats(n, outlets=5, n_lab=0, n_kontra=0, n_pro=0, **kw):
    return {**score._issue_stats(), "articles": n, "outlets": outlets, "n_lab": n_lab, "n_kontra": n_kontra,
            "n_pro": n_pro, **kw}


def test_plan_needs_enough_window_articles_and_issues():
    stats = {f"i{k}": _stats(5) for k in range(5)}
    rows, reason = score.plan(stats, {}, {}, CFG, CAL, window_articles=100)
    assert rows == [] and "artikel" in reason
    rows, reason = score.plan(dict(list(stats.items())[:4]), {}, {}, CFG, CAL, window_articles=500)
    assert rows == [] and "isu" in reason


def test_plan_ranks_and_derives_fields():
    issues = {"a": _stats(40, 15, n_lab=20, n_kontra=14, n_pro=2, posts=20, posts_6h=12, posts_6h_prev=2, video=5000,
                          video_posts=3),
              "b": _stats(4, posts=1), "c": _stats(10, articles_6h=9, articles_6h_prev=1), "d": _stats(6),
              "e": _stats(3, video=10), "tiny": _stats(2, posts=50)}
    cal = {**CAL, "triggers": [{"issue": "d", "from": "2026-10-26", "label": "Sidang kabinet"}]}
    rows, reason = score.plan(issues, {"a": 60.0}, {"a": 70.0}, CFG, cal, window_articles=400, date="2026-10-26")
    assert reason is None
    assert [r["rank"] for r in rows] == [1, 2, 3, 4, 5]
    assert "tiny" not in {r["issue_key"] for r in rows}  # under 3 articles: not on the board, not its max
    top = rows[0]
    assert top["issue_key"] == "a" and top["vm_prev"] == 70.0 and top["vm"] == 100.0
    assert top["kontra_pct"] == 70.0 and top["pro_pct"] == 10.0
    assert top["level"] == score.level_of(top["vm"], 70.0, CFG)
    c = top["components"]
    assert c["scores"] == {"articles": 100.0, "posts": 100.0, "video": 100.0} and c["viral_index"] == 100.0
    assert c["board_max"] == {"articles": 40, "posts": 20, "video": 5000}
    assert c["momentum_basis"] == "posts" and (c["momentum_6h"], c["momentum_6h_prev"]) == (12, 2)
    assert top["trigger"] == "Unggahan 6 jam terakhir 12 (kemarin 2)" and c["trigger_bonus"] == 0
    assert c["gdelt_24h"] == 60.0
    by = {r["issue_key"]: r for r in rows}
    assert by["c"]["components"]["momentum_basis"] == "articles" and by["c"]["trigger"] is None  # 9 < 10
    assert by["d"]["trigger"] == "Sidang kabinet" and by["d"]["components"]["trigger_bonus"] == 5
    assert by["b"]["kontra_pct"] is None and by["b"]["level"] is None
    assert sum(r["online_share"] for r in rows) == pytest.approx(63 / 65 * 100, abs=0.2)


def test_plan_without_social_uses_articles_only():
    rows, _ = score.plan({f"i{k}": _stats(10 + k) for k in range(5)}, {}, {}, CFG, CAL, 400)
    assert {r["components"]["momentum_basis"] for r in rows} == {"none"}
    assert all(r["components"]["scores"]["posts"] is None for r in rows)
    assert rows[0]["components"]["viral_index"] == 100.0 and rows[0]["vm"] == 80.0  # 0,6 x 100 + 0,4 x 50


def test_add_posts_buckets_and_matches_untagged_posts_by_text():
    as_of = datetime(2026, 10, 26, 0, tzinfo=UTC)

    def post(hours, platform="x", issue="karhutla", text="", views=None, likes=0):
        return {"platform": platform, "text": text, "hashtags": [], "issue_key": issue, "views": views,
                "published_at": as_of - timedelta(hours=hours), "likes": likes, "comments": 1, "shares": None}

    posts = [post(1), post(5.9), post(10), post(24.5), post(31), post(2, "tiktok", likes=100),
             post(40, "youtube", likes=10), post(3, "instagram", likes=7), post(3, "instagram", views=50, likes=7),
             post(2, issue=None, text="Kabut asap tebal di Riau"), post(2, issue=None, text="cuaca cerah"),
             post(2, issue="gone")]
    issues = {}
    assert score.add_posts(issues, posts, {"karhutla"}, as_of) == 1
    s = issues["karhutla"]
    assert s["posts"] == 7  # under 24 h, every platform (the unmatched and inactive ones dropped)
    assert (s["posts_6h"], s["posts_6h_prev"]) == (6, 1)
    assert s["video"] == 101 + 11 + 8 and s["video_posts"] == 3  # TikTok, YouTube 40 h ago, the Reel


def test_edition_writable():
    assert score.edition_writable("2026-10-20", None) is False  # seeded client edition
    assert score.edition_writable("2026-10-22", None) is True
    assert score.edition_writable("2026-10-22", {"provenance": {"pdf": "Daily_Brief.pdf", "page": 1}}) is False
    assert score.edition_writable("2026-10-22", {"provenance": None}) is False
    assert score.edition_writable("2026-10-22", {"provenance": {"pipeline": "score"}}) is True


def test_fmt_id():
    assert score.fmt_id(18460.0, 0) == "18.460"
    assert score.fmt_id(91.94) == "91,9"

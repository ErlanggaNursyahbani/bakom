import pytest

from bakom_pipeline import score

CFG = score.DEFAULT_CFG
CAL = score.DEFAULT_CAL


def test_shared_vectors_match_web(fixture_json):
    """web/test/viral.test.ts checks the same file, so pipeline and web compute the same VM."""
    v = fixture_json("vm_vectors.json")
    assert v["calibration"] == CAL
    for c in v["percentile"]:
        assert score.percentile(c["values"], c["p"]) == pytest.approx(c["expected"], abs=1e-12)
    for c in v["refs"]:
        assert list(score.refs(c["history"], c["days"], CAL, c["kind"])) == pytest.approx(c["expected"], abs=1e-12)
    for c in v["logRange"]:
        assert score.log_range(c["x"], c["lo"], c["hi"]) == pytest.approx(c["expected"], abs=1e-9)
    for c in v["momentum"]:
        got = score.momentum(c["cur"], c["base"])
        assert got == (None if c["expected"] is None else pytest.approx(c["expected"], abs=1e-9))
    for c in v["vm"]:
        assert score.compute_vm(c["viral"], c["momentum"], c["bonus"], CAL) == c["expected"]


def test_refs_use_trailing_percentiles_with_floor_and_fallback():
    hist = [0.01] * 10 + [0.02] * 20 + [0.03] * 10
    assert score.refs(hist, 2, CAL, "share") == (0.005, 0.15)  # too few days: fallback
    assert score.refs(hist[:20], 5, CAL, "share") == (0.005, 0.15)  # too few values: fallback
    lo, hi = score.refs(hist, 5, CAL, "share")
    assert lo == pytest.approx(0.01) and hi == 0.06  # p95 = 0,03 is under the floor
    assert score.refs([0.2] * 40, 5, CAL, "share") == (0.1, 0.2)  # lo kept under hi / 2


def test_log_range_and_round_half_up():
    assert score.log_range(0, 0.01, 0.1) == 0
    assert score.log_range(0.01, 0.01, 0.1) == 0
    assert score.log_range(0.1, 0.01, 0.1) == pytest.approx(100)
    assert score.log_range(0.0316, 0.01, 0.1) == pytest.approx(50, abs=0.1)
    assert score.log_range(1, 0.01, 0.1) == 100
    assert score.round1(0.25) == 0.3 and score.round1(72.05) == 72.1


def test_momentum():
    assert score.momentum(10, 10) == 50
    assert score.momentum(39, 9) == 100  # 4x
    assert score.momentum(0, 3) == 0  # a quarter
    assert score.momentum(5, None) is None
    assert score.momentum(5, 2.9) is None  # baseline too thin to read a trend


def test_compute_vm_uses_calibration():
    assert score.compute_vm(0, 50, 0, CAL) == 38.3  # 17,7 + 82,4 x 25 / 100
    assert score.compute_vm(100, 100, 5, CAL) == 100.0
    assert score.compute_vm(80, 50, 0, {**CAL, "base": 0, "span": 100, "wViral": 0.6}) == 68.0  # the old weights


@pytest.mark.parametrize("vm, tier", [(55, "grey"), (55.1, "gold"), (72, "gold"), (72.1, "red")])
def test_tier_parity_with_viral_ts(vm, tier):
    assert score.tier_of(vm, CFG) == tier


@pytest.mark.parametrize("vm, kontra, level", [
    (72.1, 60, "siaga"), (60, 50, "siaga"), (59.9, 90, "waspada"), (80, 49, "waspada"), (80, None, None),
])
def test_level_parity_with_viral_ts(vm, kontra, level):
    assert score.level_of(vm, kontra, CFG) == level


def _stats(n, outlets=5, n_lab=0, n_kontra=0, n_pro=0):
    return {"articles": n, "outlets": outlets, "n_lab": n_lab, "n_kontra": n_kontra, "n_pro": n_pro}


def _window(issues, outlets=40):
    return {"issues": issues, "articles": sum(s["articles"] for s in issues.values()), "outlets": outlets}


EMPTY = {"issues": {}, "articles": 0, "outlets": 0}


def test_plan_needs_enough_window_articles_and_issues():
    stats = {f"i{k}": _stats(5) for k in range(5)}
    rows, reason = score.plan([_window(stats)], {}, {}, CFG, CAL, window_articles=100)
    assert rows == [] and "artikel" in reason
    rows, reason = score.plan([_window(dict(list(stats.items())[:4]))], {}, {}, CFG, CAL, window_articles=500)
    assert rows == [] and "isu" in reason


def test_plan_ranks_and_derives_fields():
    now = {"a": _stats(40, 15, n_lab=20, n_kontra=14, n_pro=2), "b": _stats(4), "c": _stats(10),
           "d": _stats(6), "e": _stats(3), "tiny": _stats(2)}
    past = _window({"a": _stats(5, 4), "b": _stats(4), "c": _stats(20), "d": _stats(10), "e": _stats(10)})
    windows = [_window(now), past, EMPTY, past, past]  # a day without data does not count as history
    rows, reason = score.plan(windows, {"a": 60.0}, {"a": 70.0}, CFG, CAL, window_articles=400)
    assert reason is None
    assert [r["rank"] for r in rows] == [1, 2, 3, 4, 5]
    assert "tiny" not in {r["issue_key"] for r in rows}
    top = rows[0]
    assert top["issue_key"] == "a" and top["vm_prev"] == 70.0
    assert top["kontra_pct"] == 70.0 and top["pro_pct"] == 10.0
    assert top["level"] == score.level_of(top["vm"], 70.0, CFG)
    c = top["components"]
    # share 40/65 vs 5/49 three windows back: baseline 5/49 x 65 = 6,6 articles, 6,0x
    assert c["baseline"] == 6.6 and c["momentum_basis"] == "feeds" and c["history_days"] == 3
    assert top["trigger"] == "Porsi pemberitaan 6,0x rata-rata 3 hari sebelumnya" and c["trigger_bonus"] == 5
    assert c["gdelt_24h"] == 60.0 and c["refs"]["share"] == [0.005, 0.15]  # 15 values: fallback refs
    b = next(r for r in rows if r["issue_key"] == "b")
    assert b["kontra_pct"] is None and b["level"] is None
    assert sum(r["online_share"] for r in rows) == pytest.approx(63 / 65 * 100, abs=0.2)


def test_plan_without_history_has_flat_momentum():
    rows, _ = score.plan([_window({f"i{k}": _stats(10 + k) for k in range(5)})], {}, {}, CFG, CAL, 400)
    assert {r["components"]["momentum_basis"] for r in rows} == {"none"}
    assert all(r["trigger"] is None for r in rows)


def test_edition_writable():
    assert score.edition_writable("2026-10-20", None) is False  # seeded client edition
    assert score.edition_writable("2026-10-22", None) is True
    assert score.edition_writable("2026-10-22", {"provenance": {"pdf": "Daily_Brief.pdf", "page": 1}}) is False
    assert score.edition_writable("2026-10-22", {"provenance": None}) is False
    assert score.edition_writable("2026-10-22", {"provenance": {"pipeline": "score"}}) is True


def test_fmt_id():
    assert score.fmt_id(18460.0, 0) == "18.460"
    assert score.fmt_id(91.94) == "91,9"

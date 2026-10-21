import pytest

from bakom_pipeline import score

CFG = score.DEFAULT_CFG


def test_log_normalize_and_viral_index():
    assert score.log_normalize(0, 150) == 0
    assert score.log_normalize(150, 150) == pytest.approx(100)
    assert score.log_normalize(10_000, 150) == 100
    assert score.viral_index(150, 20) == pytest.approx(100)
    assert score.viral_index(0, 20) == pytest.approx(50)


def test_momentum():
    assert score.momentum(10, 10) == 50
    assert score.momentum(39, 9) == 100  # 4x
    assert score.momentum(0, 3) == 0  # a quarter
    assert score.momentum(5, None) is None
    assert score.momentum(5, 2.9) is None  # baseline too thin to read a trend


def test_compute_vm_matches_web_formula():
    assert score.compute_vm(80, 50) == 68.0
    assert score.compute_vm(100, 100, 5) == 100.0


@pytest.mark.parametrize("vm, tier", [(55, "grey"), (55.1, "gold"), (72, "gold"), (72.1, "red")])
def test_tier_parity_with_viral_ts(vm, tier):
    assert score.tier_of(vm, CFG) == tier


@pytest.mark.parametrize("vm, kontra, level", [
    (72.1, 60, "siaga"), (60, 50, "siaga"), (59.9, 90, "waspada"), (80, 49, "waspada"), (80, None, None),
])
def test_level_parity_with_viral_ts(vm, kontra, level):
    assert score.level_of(vm, kontra, CFG) == level


def _stats(n, outlets=5, n_lab=0, n_kontra=0, n_pro=0):
    return {"n": n, "outlets": outlets, "n_lab": n_lab, "n_kontra": n_kontra, "n_pro": n_pro}


def test_plan_needs_enough_window_articles_and_issues():
    stats = {f"i{k}": _stats(5) for k in range(5)}
    rows, reason = score.plan(stats, {}, {}, CFG, window_articles=100)
    assert rows == [] and "artikel" in reason
    rows, reason = score.plan(dict(list(stats.items())[:4]), {}, {}, CFG, window_articles=500)
    assert rows == [] and "isu" in reason


def test_plan_ranks_and_derives_fields():
    stats = {"a": _stats(40, 15, n_lab=20, n_kontra=14, n_pro=2), "b": _stats(4), "c": _stats(10),
             "d": _stats(6), "e": _stats(3), "tiny": _stats(2)}
    gdelt = {"a": {"cur": 60.0, "base": 10.0}, "b": {"cur": 1.0, "base": None}}
    rows, reason = score.plan(stats, gdelt, {"a": 70.0}, CFG, window_articles=400)
    assert reason is None
    assert [r["rank"] for r in rows] == [1, 2, 3, 4, 5]
    assert "tiny" not in {r["issue_key"] for r in rows}
    top = rows[0]
    assert top["issue_key"] == "a" and top["vm_prev"] == 70.0
    assert top["kontra_pct"] == 70.0 and top["pro_pct"] == 10.0
    assert top["level"] == score.level_of(top["vm"], 70.0, CFG)
    assert top["trigger"].startswith("Lonjakan pemberitaan 6,0x")
    assert top["components"]["trigger_bonus"] == 5
    b = next(r for r in rows if r["issue_key"] == "b")
    assert b["kontra_pct"] is None and b["level"] is None
    assert b["components"]["momentum_basis"] == "none"
    assert sum(r["online_share"] for r in rows) == pytest.approx(63 / 65 * 100, abs=0.2)


def test_edition_writable():
    assert score.edition_writable("2026-10-20", None) is False  # seeded client edition
    assert score.edition_writable("2026-10-22", None) is True
    assert score.edition_writable("2026-10-22", {"provenance": {"pdf": "Daily_Brief.pdf", "page": 1}}) is False
    assert score.edition_writable("2026-10-22", {"provenance": None}) is False
    assert score.edition_writable("2026-10-22", {"provenance": {"pipeline": "score"}}) is True


def test_fmt_id():
    assert score.fmt_id(18460.0, 0) == "18.460"
    assert score.fmt_id(91.94) == "91,9"

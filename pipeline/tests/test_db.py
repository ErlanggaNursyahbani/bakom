"""Runs the label and score flows against bakom_test inside one transaction that is always rolled
back, so nothing persists and parallel test suites are not disturbed. Skipped without TEST_DATABASE_URL."""
from datetime import datetime, timedelta, timezone

import psycopg
import pytest
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from bakom_pipeline import cli, db, ingest, label, realtime, score
from bakom_pipeline.config import env

URL = env("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL tidak diset")
ISSUES = ["karhutla", "mbg", "korupsi-hukum", "ihsg-msci-danantara", "sekolah-rakyat"]
TITLES = {"karhutla": "Kebakaran hutan meluas", "mbg": "Program MBG berjalan", "korupsi-hukum": "KPK periksa saksi",
          "ihsg-msci-danantara": "IHSG melemah", "sekolah-rakyat": "Sekolah Rakyat dibuka"}


@pytest.fixture
def con():
    try:
        c = psycopg.connect(URL, row_factory=dict_row, connect_timeout=3)
    except psycopg.OperationalError as exc:
        pytest.skip(f"bakom_test tidak terjangkau: {exc}")
    yield c
    c.rollback()
    c.close()


def _articles(as_of):
    rows = []
    for i in range(160):
        key = ISSUES[i % len(ISSUES)]
        rows.append({"url": f"https://test.example/{i}", "title": f"{TITLES[key]} {i}", "outlet": f"Outlet {i % 7}",
                     "published_at": as_of - timedelta(hours=1 + i % 20), "snippet": None, "lang": "id",
                     "source": "pipeline:rss", "raw_id": f"https://test.example/{i}", "provenance": {"feed": "t"}})
    return rows


def test_flows_end_to_end_and_seed_edition_untouched(con, monkeypatch):
    monkeypatch.delenv("TYPESAFE_API_KEY", raising=False)  # stub mode: never call the real API from tests
    for key in ISSUES:
        con.execute("insert into issues (key, name) values (%s, %s) on conflict (key) do nothing", (key, TITLES[key]))
    con.execute("""insert into editions (date, provenance) values ('2026-10-20', %s)
                   on conflict (date) do nothing""", (Jsonb({"pdf": "Daily_Brief.pdf", "page": 1}),))
    con.execute("""insert into articles (url, title, source) values ('https://test.example/0', 'Seed', 'seed')
                   on conflict (url) do nothing""")
    seed_before = con.execute("select count(*) as n from issue_snapshots where edition_date = '2026-10-20'").fetchone()

    as_of = datetime(2026, 10, 21, 23, tzinfo=timezone.utc)  # 22 Oct 06:00 WIB: still edition 22 Oct
    inserted = ingest.upsert_articles(con, _articles(as_of))
    assert inserted == 159  # /0 already exists as a seed article and is left alone
    assert con.execute("select source from articles where url = 'https://test.example/0'").fetchone()["source"] == "seed"

    res = db.track(con, "label", {"test": True}, lambda: label.run(con, ask=None))
    assert res["status"] == "ok" and res["model"] == "stub" and res["rows_out"] >= 159
    stub = con.execute("""select count(*) as n from articles where source = 'pipeline:rss'
                          and provenance->'label'->>'model' = 'stub' and sentiment is null""").fetchone()["n"]
    assert stub == 159

    # The seeded edition date is never written, even with plenty of data.
    seeded = score.run(con, as_of=datetime(2026, 10, 19, 23, tzinfo=timezone.utc))  # 20 Oct 06:00 WIB
    assert seeded["rows_out"] == 0
    after = con.execute("select count(*) as n from issue_snapshots where edition_date = '2026-10-20'").fetchone()
    assert after == seed_before

    out = score.run(con, as_of=as_of)
    assert out["skipped"] is None and out["rows_out"] >= 5 and out["edition"] == "2026-10-22"
    snaps = con.execute("select * from issue_snapshots where edition_date = '2026-10-22' order by rank").fetchall()
    assert all(s["kontra_pct"] is None for s in snaps)  # stub labels never feed % kontra
    assert con.execute("select provenance from editions where date = '2026-10-22'").fetchone()["provenance"]["pipeline"]
    again = score.run(con, as_of=as_of + timedelta(minutes=30))  # rerun replaces its own edition
    assert again["rows_out"] == out["rows_out"]
    vm_points = con.execute("""select count(*) as n from series where series_key like 'issue:%%:vm'
                               and ts > %s and ts <= %s""", (as_of - timedelta(hours=24), as_of + timedelta(minutes=30)))
    assert vm_points.fetchone()["n"] == again["rows_out"]  # one point per issue per edition, not per run

    run = con.execute("select status, rows_out from pipeline_runs where id = %s", (res["run_id"],)).fetchone()
    assert run == {"status": "ok", "rows_out": res["rows_out"]}


def test_track_records_failure(con):
    res = db.track(con, "score", {}, lambda: 1 / 0)
    assert res["status"] == "failed" and "ZeroDivisionError" in res["error"]
    row = con.execute("select status, error, finished_at from pipeline_runs where id = %s", (res["run_id"],)).fetchone()
    assert row["status"] == "failed" and row["finished_at"] is not None


def test_score_reads_gdelt_baseline_for_momentum(con):
    as_of = datetime(2026, 10, 23, 3, tzinfo=timezone.utc)
    points = [("issue:karhutla:gdelt_articles", as_of - timedelta(hours=h), 1.0) for h in range(30, 24 * 7, 6)]
    points += [("issue:karhutla:gdelt_articles", as_of - timedelta(hours=h), 10.0) for h in (2, 5, 9)]
    points += [("issue:mbg:gdelt_articles", as_of - timedelta(hours=h), 5.0) for h in (1, 3)]  # no baseline
    ingest.upsert_series(con, points)
    g = score.load_inputs(con, as_of)["gdelt"]
    assert g["karhutla"]["cur"] == 30.0
    assert 3.0 < g["karhutla"]["base"] < 5.0  # 23 points of 1 over ~5,75 days
    assert g["mbg"] == {"cur": 10.0, "base": None}


def test_stale_running_rows_are_closed(con):
    stuck = con.execute("insert into pipeline_runs (flow, status) values ('label', 'running') returning id").fetchone()["id"]
    other = con.execute("insert into pipeline_runs (flow, status) values ('retention', 'running') returning id").fetchone()["id"]
    assert cli.mark_stale_runs(con) >= 1
    rows = {r["id"]: r for r in con.execute("select id, status, finished_at from pipeline_runs where id = any(%s)",
                                            ([stuck, other],)).fetchall()}
    assert rows[stuck]["status"] == "failed" and rows[stuck]["finished_at"] is not None
    assert rows[other]["status"] == "running"  # not a `run` step: left alone


def test_run_is_skipped_while_another_holds_the_lock(con, monkeypatch):
    con.execute("select pg_advisory_lock(%s)", (cli.RUN_LOCK_KEY,))
    try:
        opened = []
        monkeypatch.setattr(db, "connect", lambda: opened.append(1) or psycopg.connect(URL, autocommit=True, row_factory=dict_row))
        monkeypatch.setattr(score, "run", lambda *a, **k: pytest.fail("score ran despite the lock"))
        assert cli.main(["run", "--steps", "score", "--dry-run"]) == 0 and opened
    finally:
        con.execute("select pg_advisory_unlock(%s)", (cli.RUN_LOCK_KEY,))


def test_search_skips_rows_known_by_url_or_title_outlet(con):
    con.execute("select 1")  # open the rolled-back transaction first, so con.transaction() below is a savepoint
    now = datetime.now(timezone.utc)
    rss_row = {"url": "https://test.example/rss-1", "title": "Harga BBM naik lagi", "outlet": "Detik",
               "published_at": now, "snippet": None, "lang": "id", "source": "pipeline:rss",
               "raw_id": "https://test.example/rss-1", "provenance": {"feed": "t"}}
    ingest.upsert_articles(con, [rss_row])

    def gnews(n, title, outlet="Detik"):
        url = f"https://news.google.com/rss/articles/test-{n}"
        return {**rss_row, "url": url, "raw_id": url, "title": title, "outlet": outlet, "source": "pipeline:gnews",
                "provenance": {"gnews_issues": ["bbm"]}}

    pulled = {"gnews": ([gnews(1, "harga bbm naik lagi", "detik"),   # same story as the RSS row: dropped
                         gnews(2, "Harga BBM naik lagi", "Tempo"),   # other outlet: kept
                         {**rss_row, "source": "pipeline:gnews"}],   # same url: dropped
                        [], 1),
              "gdelt": ([], ["bbm: RuntimeError: GDELT membatasi permintaan"], 0), "points": [], "timeline": False}
    out = realtime.write_search(con, pulled)
    assert out["rows_out"] == 1
    got = con.execute("select outlet from articles where url like 'https://news.google.com/rss/articles/test-%'").fetchall()
    assert got == [{"outlet": "Tempo"}]
    gdelt = con.execute("select last_error_at, last_ok_at from source_status where source = 'gdelt'").fetchone()
    assert gdelt["last_error_at"] is not None  # GDELT 429 is recorded, the run goes on with Google News

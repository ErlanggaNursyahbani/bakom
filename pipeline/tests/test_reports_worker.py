"""reports/worker.py against bakom_test, inside one transaction that is always rolled back. Chrome is replaced by a
stub PDF writer and Claude Code is absent, so a job runs in well under a second. Skipped without TEST_DATABASE_URL."""
import psycopg
import pytest
from psycopg.rows import dict_row

from bakom_pipeline.config import env
from bakom_pipeline.reports import render, worker

URL = env("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL tidak diset")


@pytest.fixture
def con(monkeypatch):
    try:
        c = psycopg.connect(URL, row_factory=dict_row, connect_timeout=3)
    except psycopg.OperationalError as exc:
        pytest.skip(f"bakom_test tidak terjangkau: {exc}")
    monkeypatch.setattr(worker.writer.shutil, "which", lambda _: None)  # no Claude Code: template narrative
    monkeypatch.setattr(worker, "env", lambda name: "1")  # development: fixtures stand in for missing builders
    monkeypatch.setattr(render, "html_to_pdf", lambda html, out: (out.write_bytes(b"%PDF-1.4 uji"), out)[1])
    # loop() closes its connection on return; keep this one open so the test can read the job and roll back.
    monkeypatch.setattr(c, "close", lambda: None)
    c.execute("delete from report_jobs")
    c.execute("""insert into users (email, name, role, password_hash)
                 values ('worker@bakom.test', 'Uji Worker', 'analyst', 'x') on conflict (email) do nothing""")
    yield c
    c.rollback()
    psycopg.Connection.close(c)


def queue(con, kind="daily_lite", day="2026-10-26", **cols):
    uid = con.execute("select id from users where email = 'worker@bakom.test'").fetchone()["id"]
    extra = "".join(f", {k}" for k in cols)
    marks = "".join(", %s" for _ in cols)
    return con.execute(f"insert into report_jobs (kind, edition_date, requested_by{extra}) values (%s, %s, %s{marks}) returning id",
                       (kind, day, uid, *cols.values())).fetchone()["id"]


def job(con, jid):
    return con.execute("select * from report_jobs where id = %s", (jid,)).fetchone()


def test_queued_job_runs_to_a_private_sample_report(con, monkeypatch):
    monkeypatch.delitem(worker.BUILDERS, "daily_lite")  # the fixture stands in for a kind with no builder
    jid = queue(con)
    assert worker.loop(con, once=True) == 1
    j = job(con, jid)
    assert (j["status"], j["progress"], j["stage"], j["error"]) == ("done", 100, None, None)
    assert j["filename"] == "Daily_Brief_Bakom_26Okt2026_Lite.pdf" and bytes(j["pdf"]) == b"%PDF-1.4 uji"
    assert j["html"].count('<section class="page') == 18 and j["sample"] is True
    assert j["narrative_source"] == "template" and j["publication"] == "private"
    assert j["summary"].startswith("Daily Brief Lite v2 untuk Senin, 26 Oktober")  # the fixture's own WhatsApp text


def test_oldest_job_is_claimed_first(con):
    first, second = queue(con), queue(con)
    claimed = worker.claim(con)
    assert claimed["id"] == first and job(con, first)["status"] == "running" and job(con, second)["status"] == "queued"


def test_without_the_dev_flag_a_kind_without_builder_is_not_available(con, monkeypatch):
    monkeypatch.setattr(worker, "env", lambda name: "")
    monkeypatch.delitem(worker.BUILDERS, "daily_lite")
    jid = queue(con)
    worker.loop(con, once=True)
    assert job(con, jid)["status"] == "failed" and "belum tersedia" in job(con, jid)["error"]


def test_a_failure_is_written_to_the_row(con, monkeypatch):
    monkeypatch.delitem(worker.FIXTURE, "topik")  # a kind with neither builder nor fixture
    monkeypatch.delitem(worker.BUILDERS, "topik")
    jid = queue(con, kind="topik")
    worker.loop(con, once=True)
    j = job(con, jid)
    assert j["status"] == "failed" and "belum tersedia" in j["error"] and j["pdf"] is None


def test_a_job_left_running_by_a_dead_worker_fails(con):
    jid = queue(con, status="running", stage="narasi", progress=40)
    con.execute("update report_jobs set started_at = now() - interval '1 hour' where id = %s", (jid,))
    assert worker.reap(con) == 1
    assert job(con, jid)["status"] == "failed"


def test_progress_moves_inside_its_stage(con):
    jid = queue(con, status="running", stage="data")
    worker.progress(con, jid, "narasi", 0.5)
    assert (job(con, jid)["stage"], job(con, jid)["progress"]) == ("narasi", 45)

"""reports/store.py and reports/deliver.py against bakom_test, inside one transaction that is always rolled back.
Skipped without TEST_DATABASE_URL."""
import subprocess
from pathlib import Path

import psycopg
import pytest
from psycopg.rows import dict_row

from bakom_pipeline.config import env
from bakom_pipeline.reports import deliver, store

URL = env("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL tidak diset")
PDF = b"%PDF-1.4 uji"
DAY = "2026-10-20"


@pytest.fixture
def con():
    try:
        c = psycopg.connect(URL, row_factory=dict_row, connect_timeout=3)
    except psycopg.OperationalError as exc:
        pytest.skip(f"bakom_test tidak terjangkau: {exc}")
    c.execute("delete from generated_reports")  # rolled back with the rest
    yield c
    c.rollback()
    c.close()


def row(con, kind="daily", date=DAY):
    return con.execute("select * from generated_reports where kind = %s and edition_date = %s", (kind, date)).fetchone()


def test_save_inserts_a_draft_and_replaces_only_drafts_or_rejected(con):
    first = store.save(con, "daily", DAY, "Daily_Brief_Bakom_20Okt2026.pdf", PDF, {"kind": "daily"}, "template")
    r = row(con)
    assert r["id"] == first and r["status"] == "draft" and bytes(r["pdf"]) == PDF and r["size_bytes"] == len(PDF)
    assert len(r["sha256"]) == 64 and r["data"] == {"kind": "daily"}

    assert store.save(con, "daily", DAY, "Daily_Brief_Bakom_20Okt2026.pdf", PDF + b"2", {"v": 2}, "llm") == first
    assert bytes(row(con)["pdf"]) == PDF + b"2" and row(con)["narrative_source"] == "llm"

    con.execute("update generated_reports set status = 'rejected' where id = %s", (first,))
    assert store.save(con, "daily", DAY, "Daily_Brief_Bakom_20Okt2026.pdf", PDF, {"v": 3}, "template") == first
    assert row(con)["status"] == "draft"

    con.execute("update generated_reports set status = 'published', published_at = now() where id = %s", (first,))
    assert store.save(con, "daily", DAY, "Daily_Brief_Bakom_20Okt2026.pdf", b"%PDF baru", {"v": 4}, "llm") is None
    kept = row(con)
    assert kept["status"] == "published" and bytes(kept["pdf"]) == PDF and kept["data"] == {"v": 3}


def test_save_prunes_drafts_after_30_days_and_published_after_90(con):
    today = con.execute("select (now() at time zone 'Asia/Jakarta')::date as d").fetchone()["d"]
    for kind, age, status in (("daily", 31, "draft"), ("media", 31, "published"), ("mbg", 91, "published"),
                              ("media", 29, "draft")):
        con.execute(
            """insert into generated_reports (kind, edition_date, status, filename, pdf, sha256, size_bytes, data,
                 narrative_source, published_at)
               values (%s, %s::date - %s, %s, 'X.pdf', 'x', repeat('a', 64), 1, '{}', 'template',
                 case when %s = 'published' then now() end)""",
            (kind, today, age, status, status),
        )
    store.save(con, "daily", today.isoformat(), "Daily_Brief.pdf", PDF, {}, "template")
    left = {(r["kind"], (today - r["edition_date"]).days) for r in
            con.execute("select kind, edition_date from generated_reports").fetchall()}
    assert left == {("media", 31), ("media", 29), ("daily", 0)}


def test_save_auto_publishes_when_the_runner_says_so(con, monkeypatch):
    monkeypatch.setenv("BAKOM_REPORTS_AUTO_PUBLISH", "1")
    rid = store.save(con, "daily", DAY, "Daily_Brief_Bakom_20Okt2026.pdf", PDF, {}, "llm")
    r = row(con)
    assert r["id"] == rid and r["status"] == "published" and r["published_at"] is not None and r["published_by"] is None
    assert store.save(con, "daily", DAY, "Daily_Brief_Bakom_20Okt2026.pdf", b"%PDF baru", {}, "llm") is None
    con.execute("update generated_reports set status = 'draft', published_at = null where id = %s", (rid,))  # Tarik
    assert store.save(con, "daily", DAY, "Daily_Brief_Bakom_20Okt2026.pdf", b"%PDF baru", {}, "llm") == rid
    assert row(con)["status"] == "published" and bytes(row(con)["pdf"]) == b"%PDF baru"


def test_deliver_dms_only_the_fixed_recipient_once_per_report(con, monkeypatch):
    pub = store.save(con, "daily", DAY, "Daily_Brief_Bakom_20Okt2026.pdf", PDF, {}, "template")
    store.save(con, "media", DAY, "Media_Summary_Bakom_20Okt2026.pdf", PDF, {}, "template")  # stays a draft
    old = store.save(con, "mbg", DAY, "Media_Summary_MBG_Bakom_20Okt2026.pdf", PDF, {}, "template")
    con.execute("update generated_reports set status = 'published', published_at = now() where id = %s", (pub,))
    con.execute("update generated_reports set status = 'published', published_at = now() - interval '3 days' where id = %s",
                (old,))
    calls = []

    def fake_run(cmd, cwd=None, **_kw):
        files = [cmd[i + 1] for i, a in enumerate(cmd) if a == "--file"]
        calls.append((cmd, cwd, (Path(cwd) / files[0]).read_bytes() if files else None))
        return subprocess.CompletedProcess(cmd, 0, "{}", "")

    monkeypatch.setattr(deliver.subprocess, "run", fake_run)
    out = deliver.run(con)
    assert out["sent"] == ["Daily_Brief_Bakom_20Okt2026.pdf"] and len(calls) == 2
    for cmd, _cwd, _body in calls:
        assert cmd[:5] == ["lark-cli", "im", "+messages-send", "--as", "bot"]
        assert cmd[5:7] == ["--user-id", "ou_0094adf591157817e419499a11fd9adb"] and "--chat-id" not in cmd
        key = cmd[cmd.index("--idempotency-key") + 1]
        assert len(key) <= 50
    assert calls[0][0][7:9] == ["--text", "Laporan harian Bakom 20-10-2026: Daily Brief (PDF terlampir)."]
    assert calls[1][0][7:9] == ["--file", "Daily_Brief_Bakom_20Okt2026.pdf"] and calls[1][2] == PDF
    assert row(con)["delivered_at"] is not None
    assert deliver.run(con)["rows_out"] == 0 and len(calls) == 2


def test_deliver_raises_when_lark_cli_fails(con, monkeypatch):
    con.execute("update generated_reports set delivered_at = now()")
    pub = store.save(con, "daily", DAY, "Daily_Brief_Bakom_20Okt2026.pdf", PDF, {}, "template")
    con.execute("update generated_reports set status = 'published', published_at = now() where id = %s", (pub,))
    monkeypatch.setattr(deliver.subprocess, "run",
                        lambda cmd, **_kw: subprocess.CompletedProcess(cmd, 1, "", "forbidden"))
    with pytest.raises(RuntimeError, match="forbidden"):
        deliver.run(con)
    assert row(con)["delivered_at"] is None

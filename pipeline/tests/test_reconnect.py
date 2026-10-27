"""Neon drops a connection left idle through a long pull: data and bookkeeping go through a fresh one."""
import psycopg
import pytest

from bakom_pipeline import cli, db


class FakeCon:
    def __init__(self, dead=False, lock=True):
        self.dead, self.lock, self.closed, self.sql = dead, lock, False, []

    def execute(self, sql, params=None):
        if self.dead or self.closed:
            raise psycopg.OperationalError("the connection is closed")
        self.sql.append(sql)
        row = {"id": 7, "ok": self.lock}
        return type("Cur", (), {"fetchone": lambda _: row})()

    def close(self):
        self.closed = True

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def test_track_finishes_on_a_fresh_connection_when_the_body_dropped_it(monkeypatch):
    con, fresh = FakeCon(), FakeCon()
    monkeypatch.setattr(db, "connect", lambda: fresh)
    res = db.track(con, "ingest", {}, lambda: con.close() or {"rows_in": 3, "rows_out": 2})
    assert res["status"] == "ok" and res["run_id"] == 7
    assert any("update pipeline_runs" in s for s in fresh.sql) and fresh.closed


def test_alive_keeps_a_live_connection_and_replaces_a_dropped_one(monkeypatch):
    live = FakeCon()
    assert db.alive(live) is live
    dead, fresh = FakeCon(dead=True), FakeCon()
    monkeypatch.setattr(db, "connect", lambda: fresh)
    assert db.alive(dead) is fresh and dead.closed


def test_connect_retries_a_transient_dns_failure(monkeypatch):
    calls, sleeps = [], []

    def flaky(*a, **k):
        calls.append(1)
        if len(calls) < db.CONNECT_ATTEMPTS:
            raise psycopg.OperationalError("failed to resolve host 'x.neon.tech'")
        return "con"

    monkeypatch.setattr(psycopg, "connect", flaky)
    monkeypatch.setattr(db.time, "sleep", sleeps.append)
    assert db.connect("postgresql://x") == "con" and len(sleeps) == db.CONNECT_ATTEMPTS - 1
    calls.clear()
    monkeypatch.setattr(psycopg, "connect", lambda *a, **k: (_ for _ in ()).throw(psycopg.OperationalError("down")))
    with pytest.raises(psycopg.OperationalError):
        db.connect("postgresql://x")


def test_revive_retakes_the_run_lock_or_gives_up(monkeypatch):
    monkeypatch.setattr(cli, "SEARCH_LOCK_WAIT_S", 0)
    fresh = FakeCon()
    monkeypatch.setattr(db, "connect", lambda: fresh)
    assert cli._revive(FakeCon(dead=True)) is fresh and any("advisory_lock" in s for s in fresh.sql)
    taken = FakeCon(lock=False)  # a `search` took the lock while the session was gone
    monkeypatch.setattr(db, "connect", lambda: taken)
    with pytest.raises(cli.LockLost):
        cli._revive(FakeCon(dead=True))
    assert taken.closed

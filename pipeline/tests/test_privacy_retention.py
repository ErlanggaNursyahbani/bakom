"""Citizen pseudonymisation, per-source raw retention, the DB retention prune and the Prefect entry point."""
import json
from datetime import datetime, timezone

import psycopg
import pytest
from psycopg.rows import dict_row

from bakom_pipeline import cli, ingest, retention
from bakom_pipeline.config import env
from bakom_pipeline.privacy import pseudonymise, scrub_citizen

KEY = "test-key-not-a-secret-but-32-bytes-long"


def test_pseudonymise_is_keyed_stable_and_normalised():
    a = pseudonymise("@WargaBiasa", KEY)
    assert a == pseudonymise("wargabiasa", KEY) and a.startswith("w_") and "warga" not in a
    assert a != pseudonymise("wargabiasa", "other-key-also-at-least-32-bytes-long")
    for weak in ("", "change-me", "x" * 31):
        with pytest.raises(RuntimeError):
            pseudonymise("wargabiasa", weak)


def test_scrub_keeps_public_accounts_and_other_fields():
    rec = {"handle": "@wargabiasa", "author": "Kemenkeu RI", "text": "isi", "likes": 3}
    out = scrub_citizen(rec, KEY, public_handles=frozenset({"kemenkeu ri"}))
    assert out["handle"] == pseudonymise("wargabiasa", KEY)
    assert out["author"] == "Kemenkeu RI" and out["text"] == "isi" and out["likes"] == 3
    assert rec["handle"] == "@wargabiasa"  # input untouched


def test_scrub_reaches_nested_authors_other_handle_fields_and_mentions():
    rec = {
        "user": {"screen_name": "WargaBiasa", "name": "Budi Warga", "followers": 10},
        "replies": [{"author": {"display_name": "warga2"}}],
        "text": "cc @wargabiasa dan @KemenkeuRI, kirim ke budi@mail.id",
    }
    out = scrub_citizen(rec, KEY, public_handles=frozenset({"kemenkeuri"}))
    assert out["user"]["screen_name"] == pseudonymise("wargabiasa", KEY)
    assert out["user"]["name"] == pseudonymise("budi warga", KEY) and out["user"]["followers"] == 10
    assert out["replies"][0]["author"]["display_name"] == pseudonymise("warga2", KEY)
    assert out["text"] == f"cc @{pseudonymise('wargabiasa', KEY)} dan @KemenkeuRI, kirim ke budi@mail.id"
    assert "WargaBiasa" not in json.dumps(out) and "Budi" not in json.dumps(out)


def test_scrub_refuses_a_weak_key_even_without_handles():
    with pytest.raises(RuntimeError):
        scrub_citizen({"likes": 1}, "change-me")


def test_citizen_raw_is_pseudonymised_and_kept_7_days(tmp_path, monkeypatch):
    monkeypatch.setenv("CITIZEN_HMAC_KEY", KEY)
    ts = datetime(2026, 10, 21, 1, tzinfo=timezone.utc)
    ingest.persist_raw("x", [{"handle": "@wargabiasa", "text": "t"}], ts, tmp_path)
    line = json.loads((tmp_path / "x" / "2026-10-21.jsonl").read_text())
    assert line["handle"] == pseudonymise("wargabiasa", KEY)
    for source, day in (("x", "2026-10-13"), ("x", "2026-10-15"), ("rss", "2026-10-13")):
        (tmp_path / source / f"{day}.jsonl").parent.mkdir(exist_ok=True)
        (tmp_path / source / f"{day}.jsonl").write_text("{}\n")
    assert ingest.prune_raw(tmp_path, keep_days=30, today="2026-10-21") == 1  # only x/2026-10-13 (> 7 days)
    assert not (tmp_path / "x" / "2026-10-13.jsonl").exists()
    assert (tmp_path / "x" / "2026-10-15.jsonl").exists() and (tmp_path / "rss" / "2026-10-13.jsonl").exists()


def test_serve_subcommand_is_wired(monkeypatch):
    from bakom_pipeline import flows

    called = []
    monkeypatch.setattr(flows, "serve_all", lambda: called.append(True))
    assert cli.main(["serve"]) == 0 and called


URL = env("TEST_DATABASE_URL")


@pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL tidak diset")
def test_retention_prunes_expired_sessions_and_old_attempts(tmp_path):
    try:
        con = psycopg.connect(URL, row_factory=dict_row, connect_timeout=3)
    except psycopg.OperationalError as exc:
        pytest.skip(f"bakom_test tidak terjangkau: {exc}")
    try:
        uid = con.execute("""insert into users (email, name, role, password_hash)
                             values ('retensi@bakom.test', 'Retensi', 'viewer', 'x') returning id""").fetchone()["id"]
        con.execute("""insert into sessions (token_hash, user_id, expires_at) values
                       ('ret-old', %s, now() - interval '1 minute'), ('ret-live', %s, now() + interval '1 hour')""",
                    (uid, uid))
        con.execute("""insert into login_attempts (key, ts) values
                       ('email:retensi@bakom.test', now() - interval '91 days'),
                       ('email:retensi@bakom.test', now() - interval '1 day')""")
        out = retention.run(con, tmp_path)
        left = con.execute("select token_hash from sessions where user_id = %s", (uid,)).fetchall()
        attempts = con.execute("select count(*) as n from login_attempts where key = 'email:retensi@bakom.test'").fetchone()
        assert [r["token_hash"] for r in left] == ["ret-live"]
        assert attempts["n"] == 1 and out["sessions"] >= 1 and out["login_attempts"] >= 1
    finally:
        con.rollback()
        con.close()

"""Apify connector: locks, input building, item mapping, pseudonymisation, mocked HTTP. No test reaches Apify."""
import json
from datetime import datetime, timedelta, timezone

import httpx
import psycopg
import pytest
from psycopg.rows import dict_row

from bakom_pipeline import apify, cli, db, ingest, label
from bakom_pipeline.config import env
from bakom_pipeline.privacy import pseudonymise

KEY = "test-key-not-a-secret-but-32-bytes-long"
NOW = datetime(2026, 10, 23, 5, tzinfo=timezone.utc)
START = NOW - timedelta(days=7)
KEYS = {"mbg", "karhutla"}
PROV = {"actor": "a", "apify_run_id": "r1", "fetched_at": NOW.isoformat()}


def tiktok_item(**over):
    return {"id": "7301", "text": "Antre MBG di sekolah @tetangga cc 08123456789 #mbg",
            "createTimeISO": "2026-10-22T03:00:00.000Z", "webVideoUrl": "https://www.tiktok.com/@wargabiasa/video/7301",
            "diggCount": 120, "commentCount": 8, "shareCount": 5, "playCount": 4000,
            "hashtags": [{"id": "1", "name": "mbg"}, {"id": "2", "name": "FYP"}],
            "authorMeta": {"name": "wargabiasa", "nickName": "Budi Warga", "verified": False, "id": "99",
                           "avatar": "https://p16/x.jpg", "signature": "bio"},
            "musicMeta": {"musicAuthor": "Budi Warga"}, **over}


def ig_item(**over):
    return {"id": "3301", "shortCode": "Cx1", "url": "https://www.instagram.com/p/Cx1/", "caption": "Kabut asap lagi",
            "timestamp": "2026-10-21T10:00:00.000Z", "ownerUsername": "warga.ig", "ownerFullName": "Siti",
            "ownerId": "55", "likesCount": -1, "commentsCount": 3, "hashtags": ["karhutla"],
            "latestComments": [{"ownerUsername": "lain", "text": "x"}], **over}


@pytest.fixture
def unlocked(monkeypatch):
    monkeypatch.setenv("BAKOM_APIFY_ENABLED", "1")
    monkeypatch.setenv("APIFY_TOKEN", "tok-secret")
    monkeypatch.setenv("CITIZEN_HMAC_KEY", KEY)


# ------------------------------------------------------------------------------------------------- locks


@pytest.mark.parametrize("enabled,token", [("", "tok"), ("0", "tok"), ("1", ""), ("1", "  ")])
def test_locked_unless_enabled_and_token(monkeypatch, enabled, token):
    monkeypatch.setenv("BAKOM_APIFY_ENABLED", enabled)
    monkeypatch.setenv("APIFY_TOKEN", token)
    with pytest.raises(SystemExit):
        apify.unlock()


def test_cli_refuses_before_touching_db_or_network(monkeypatch):
    monkeypatch.delenv("BAKOM_APIFY_ENABLED", raising=False)
    monkeypatch.setenv("APIFY_TOKEN", "tok")
    monkeypatch.setattr(db, "connect", lambda *a: pytest.fail("DB dibuka padahal terkunci"))
    with pytest.raises(SystemExit, match="terkunci"):
        cli.main(["apify", "--platform", "tiktok", "--max-items", "10", "--dry-run"])


@pytest.mark.parametrize("n", ["0", "501", "-5"])
def test_max_items_ceiling(unlocked, monkeypatch, n):
    monkeypatch.setattr(db, "connect", lambda *a: pytest.fail("DB dibuka"))
    with pytest.raises(SystemExit, match="max-items"):
        cli.main(["apify", "--platform", "tiktok", "--max-items", n])


def test_max_items_is_required(unlocked):
    with pytest.raises(SystemExit):
        cli.main(["apify", "--platform", "tiktok"])


class FakeCon:
    def execute(self, *_a, **_k):
        return self

    def fetchall(self):
        return [{"key": "mbg", "name": "MBG"}, {"key": "karhutla", "name": "Karhutla"}]

    def close(self):
        pass


def test_dry_run_prints_plan_without_any_http(unlocked, monkeypatch, capsys):
    monkeypatch.setattr(db, "connect", lambda *a: FakeCon())
    monkeypatch.setattr(httpx.Client, "send", lambda *a, **k: pytest.fail("HTTP dipanggil saat dry run"))
    monkeypatch.setattr(apify, "run", lambda *a, **k: pytest.fail("run dipanggil saat dry run"))
    assert cli.main(["apify", "--platform", "tiktok", "--max-items", "100", "--since", "7d", "--dry-run"]) == 0
    out = json.loads(capsys.readouterr().out)
    assert out["dry_run"] and out["actor"] == "clockworks~tiktok-scraper" and out["max_items"] == 100
    assert out["input"]["searchQueries"] == ["makan bergizi gratis", "karhutla"]
    assert out["input"]["oldestPostDateUnified"] == "8" and out["window"]["since"] == "7 days, 0:00:00"
    assert out["estimated_usd"] == 0.405 and out["citizen_hmac_key_ok"] is True
    assert "tok-secret" not in json.dumps(out)


# ------------------------------------------------------------------------------------------------- input + cost


def test_inputs_split_max_items_over_active_issues():
    tt = apify.build_input("tiktok", ["mbg", "karhutla", "bukan-isu"], 100, timedelta(hours=24))
    assert tt["searchQueries"] == ["makan bergizi gratis", "karhutla"] and tt["resultsPerPage"] == 50
    assert tt["oldestPostDateUnified"] == "2" and tt["shouldDownloadVideos"] is False
    ig = apify.build_input("instagram", ["3-juta-rumah", "mbg"], 9, timedelta(days=7))
    assert ig == {"hashtags": ["3jutarumah", "makanbergizigratis"], "resultsType": "posts", "resultsLimit": 4,
                  "keywordSearch": False}
    # Fewer items than issues: one result for each of the first max_items issues.
    one = apify.build_input("instagram", ["mbg", "karhutla", "ckg"], 2, timedelta(days=1))
    assert one["hashtags"] == ["makanbergizigratis", "karhutla"] and one["resultsLimit"] == 1


def test_estimates_follow_documented_prices():
    assert apify.estimate_usd("tiktok", 100) == 0.405
    assert apify.estimate_usd("instagram", 100) == 0.26
    assert apify.estimate_usd("tiktok", 500) == 2.005


# ------------------------------------------------------------------------------------------------- mapping


def test_tiktok_citizen_is_pseudonymised_and_tagged():
    row = apify.map_item("tiktok", tiktok_item(), KEY, KEYS, START, PROV)
    assert row["author_hash"] == pseudonymise("wargabiasa", KEY) and row["author_handle"] is None
    assert row["url"] == "https://www.tiktok.com/embed/v2/7301"
    assert row["text"] == "Antre MBG di sekolah cc #mbg"  # mention and phone number removed
    assert row["issue_key"] == "mbg" and row["hashtags"] == ["fyp", "mbg"]
    assert (row["likes"], row["comments"], row["shares"], row["views"]) == (120, 8, 5, 4000)
    assert row["published_at"] == datetime(2026, 10, 22, 3, tzinfo=timezone.utc)
    assert "wargabiasa" not in json.dumps(row, default=str) and "Budi" not in json.dumps(row, default=str)


def test_verified_and_allowlisted_accounts_keep_their_handle(monkeypatch):
    item = tiktok_item(authorMeta={"name": "kemenkeuri", "verified": True},
                       webVideoUrl="https://www.tiktok.com/@kemenkeuri/video/7301")
    row = apify.map_item("tiktok", item, KEY, KEYS, START, PROV)
    assert row["author_handle"] == "kemenkeuri" and row["author_verified"]
    assert row["url"] == "https://www.tiktok.com/@kemenkeuri/video/7301"
    monkeypatch.setitem(apify.PUBLIC_HANDLES, "instagram", frozenset({"warga.ig"}))
    assert apify.map_item("instagram", ig_item(), KEY, KEYS, START, PROV)["author_handle"] == "warga.ig"


def test_instagram_mapping():
    row = apify.map_item("instagram", ig_item(), KEY, KEYS, START, PROV)
    assert row["url"] == "https://www.instagram.com/p/Cx1/" and row["author_handle"] is None
    assert row["likes"] is None and row["comments"] == 3  # -1 = hidden like count
    assert row["issue_key"] == "karhutla" and row["provenance"] == PROV


def test_items_outside_the_window_or_without_author_are_dropped():
    assert apify.map_item("tiktok", tiktok_item(createTimeISO="2026-10-01T00:00:00Z"), KEY, KEYS, START, PROV) is None
    assert apify.map_item("instagram", ig_item(ownerUsername=""), KEY, KEYS, START, PROV) is None
    assert apify.map_item("instagram", ig_item(timestamp=None), KEY, KEYS, START, PROV) is None
    epoch = apify.map_item("tiktok", tiktok_item(createTimeISO=None, createTime=1792638000), KEY, KEYS, START, PROV)
    assert epoch["published_at"] == datetime.fromtimestamp(1792638000, timezone.utc)


def test_raw_file_is_minimised_and_pseudonymised(tmp_path):
    path = apify.persist("tiktok", "r1", [tiktok_item()], NOW, KEY, tmp_path)
    assert path == tmp_path / "apify" / "tiktok" / "2026-10-23_r1.jsonl"
    line = path.read_text()
    assert "wargabiasa" not in line and "Budi" not in line and "tetangga" not in line and "avatar" not in line
    rec = json.loads(line)
    assert rec["authorMeta"]["name"] == pseudonymise("wargabiasa", KEY) and rec["hashtags"] == ["mbg", "FYP"]
    ig = apify.persist("instagram", "r2", [ig_item()], NOW, KEY, tmp_path).read_text()
    assert "warga.ig" not in ig and "Siti" not in ig and "latestComments" not in ig and "ownerId" not in ig


def test_apify_raw_files_are_pruned_after_7_days(tmp_path):
    d = tmp_path / "apify" / "tiktok"
    d.mkdir(parents=True)
    (d / "2026-10-13_old.jsonl").write_text("{}\n")
    (d / "2026-10-15_new.jsonl").write_text("{}\n")
    assert ingest.prune_raw(tmp_path, today="2026-10-21") == 1
    assert not (d / "2026-10-13_old.jsonl").exists() and (d / "2026-10-15_new.jsonl").exists()


# ------------------------------------------------------------------------------------------------- HTTP (mocked)


def apify_mock(calls, items, statuses=("RUNNING", "SUCCEEDED")):
    statuses = list(statuses)

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        assert req.headers["authorization"] == "Bearer tok-secret" and "tok-secret" not in str(req.url)
        if req.method == "POST":
            return httpx.Response(201, json={"data": {"id": "run1", "status": statuses.pop(0), "defaultDatasetId": "ds1"}})
        if "/actor-runs/" in req.url.path:
            return httpx.Response(200, json={"data": {"id": "run1", "status": statuses.pop(0), "defaultDatasetId": "ds1"}})
        return httpx.Response(200, json=items)

    return httpx.Client(transport=httpx.MockTransport(handler))


def test_fetch_starts_capped_run_polls_and_reads_dataset():
    calls = []
    run, items = apify.fetch(apify_mock(calls, [tiktok_item()]), "tiktok", {"x": 1}, 100, "tok-secret")
    assert run["status"] == "SUCCEEDED" and len(items) == 1
    start, poll, data = calls
    assert start.url.path == "/v2/acts/clockworks~tiktok-scraper/runs"
    assert start.url.params["maxItems"] == "100" and start.url.params["maxTotalChargeUsd"] == "0.405"
    assert json.loads(start.content) == {"x": 1}
    assert poll.url.path == "/v2/actor-runs/run1" and data.url.path == "/v2/datasets/ds1/items"
    assert data.url.params["limit"] == "100"


def test_fetch_error_does_not_leak_the_token():
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(401, json={"error": "bad"})))
    with pytest.raises(RuntimeError) as exc:
        apify.fetch(client, "instagram", {}, 10, "tok-secret")
    assert "401" in str(exc.value) and "tok-secret" not in str(exc.value)


def test_run_refuses_without_hmac_key_before_any_http(monkeypatch, tmp_path):
    monkeypatch.setattr(apify, "env", lambda name: "")
    client = httpx.Client(transport=httpx.MockTransport(lambda r: pytest.fail("HTTP tanpa kunci HMAC")))
    with pytest.raises(RuntimeError, match="CITIZEN_HMAC_KEY"):
        apify.run(None, "tiktok", ["mbg"], 10, timedelta(days=1), "tok-secret", client, tmp_path)


# ------------------------------------------------------------------------------------------------- DB (bakom_test)

URL = env("TEST_DATABASE_URL")


@pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL tidak diset")
def test_run_writes_raw_then_social_posts_and_source_status(monkeypatch, tmp_path):
    try:
        con = psycopg.connect(URL, row_factory=dict_row, connect_timeout=3)
    except psycopg.OperationalError as exc:
        pytest.skip(f"bakom_test tidak terjangkau: {exc}")
    monkeypatch.setattr(apify, "env", lambda name: KEY)
    monkeypatch.setattr(apify, "now_utc", lambda: NOW)
    try:
        for k in KEYS:
            con.execute("insert into issues (key, name) values (%s, %s) on conflict (key) do nothing", (k, k))
        items = [tiktok_item(), tiktok_item(id="7302", createTimeISO="2026-09-01T00:00:00Z")]
        out = apify.run(con, "tiktok", sorted(KEYS), 10, timedelta(days=7), "tok-secret",
                        apify_mock([], items), tmp_path)
        assert out["rows_in"] == 2 and out["in_window"] == 1 and out["rows_out"] == 1
        assert (tmp_path / "apify" / "tiktok" / "2026-10-23_run1.jsonl").read_text().count("\n") == 2
        row = con.execute("select * from social_posts where platform = 'tiktok' and external_id = '7301'").fetchone()
        assert row["author_handle"] is None and row["issue_key"] == "mbg" and row["provenance"]["apify_run_id"] == "run1"
        src = con.execute("select items_24h from source_status where source = 'apify:tiktok'").fetchone()
        assert src["items_24h"] == 0  # published 26 h before NOW
        again = apify.run(con, "tiktok", sorted(KEYS), 10, timedelta(days=7), "tok-secret",
                          apify_mock([], [tiktok_item(diggCount=999)]), tmp_path)
        assert again["rows_out"] == 0
        assert con.execute("select likes from social_posts where external_id = '7301'").fetchone()["likes"] == 999
        with pytest.raises(RuntimeError, match="ABORTED"):  # a capped/aborted run keeps its items, fails the step
            apify.run(con, "tiktok", sorted(KEYS), 10, timedelta(days=7), "tok-secret",
                      apify_mock([], [tiktok_item(id="7303")], statuses=("ABORTED",)), tmp_path)
        assert con.execute("select 1 from social_posts where external_id = '7303'").fetchone()
        err = con.execute("select last_error from source_status where source = 'apify:tiktok'").fetchone()
        assert "ABORTED" in err["last_error"]
        assert label.active_issues(con)  # the CLI's issue source still answers
    finally:
        con.rollback()
        con.close()

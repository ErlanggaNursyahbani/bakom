"""Apify connector: locks, input building, item mapping, pseudonymisation, mocked HTTP. No test reaches Apify."""
import json
import re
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
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", out["input"]["oldestPostDateUnified"]) and out["window"]["since"] == "7 days, 0:00:00"
    assert out["estimated_usd"] == 0.405 and out["citizen_hmac_key_ok"] is True
    assert "tok-secret" not in json.dumps(out)


# ------------------------------------------------------------------------------------------------- input + cost


def test_inputs_split_max_items_over_active_issues():
    tt = apify.build_input("tiktok", ["mbg", "karhutla", "bukan-isu"], 100, timedelta(hours=24))
    assert tt["searchQueries"] == ["makan bergizi gratis", "karhutla"] and tt["resultsPerPage"] == 50
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", tt["oldestPostDateUnified"]) and tt["shouldDownloadVideos"] is False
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
    assert start.url.params["maxItems"] == "100" and start.url.params["maxTotalChargeUsd"] == "0.5"  # estimate 0.405, floored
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


# ------------------------------------------------------------------------------------------------- X, Facebook, YouTube, Threads


def x_item(**over):
    return {"type": "tweet", "id": "1850001", "url": "https://x.com/wargax/status/1850001",
            "twitterUrl": "https://twitter.com/wargax/status/1850001",
            "text": "MBG telat lagi @temanku hub 0812-3456-7890 #MBG #sekolah",
            "createdAt": "Thu Oct 22 03:00:00 +0000 2026", "likeCount": 40, "replyCount": 6, "retweetCount": 9,
            "quoteCount": 1, "viewCount": 900, "lang": "in",
            "author": {"userName": "wargax", "name": "Rina Warga", "isVerified": False, "isBlueVerified": True,
                       "verifiedType": None, "id": "77", "profilePicture": "https://pbs/x.jpg", "followers": 12},
            **over}


def fb_item(**over):
    return {"postId": "9901", "url": "https://www.facebook.com/kemenkeuri/posts/9901", "pageName": "kemenkeuri",
            "facebookUrl": "https://www.facebook.com/kemenkeuri", "text": "Karhutla ditangani #karhutla",
            "time": "2026-10-22T05:00:00+0000", "timestamp": 1792645200, "likes": 300, "comments": 20, "shares": 7,
            "user": {"id": "100064", "name": "Kementerian Keuangan", "profilePic": "https://fb/p.jpg"}, **over}


def yt_item(**over):
    return {"id": "abc123XYZ", "title": "Liputan MBG di Bogor", "url": "https://www.youtube.com/watch?v=abc123XYZ",
            "text": "Warga antre. Kontak warga@mail.com, @tetangga #MBG", "date": "2026-10-21T08:00:00.000Z",
            "viewCount": 5000, "likes": 210, "commentsCount": 33, "channelName": "Budi Vlog",
            "channelUrl": "https://www.youtube.com/@budivlog", "numberOfSubscribers": 120,
            "thumbnailUrl": "https://i.ytimg/x.jpg", "comments": [{"author": "@lain", "text": "x"}], **over}


def th_item(**over):
    return {"type": "post", "postId": "3456", "code": "DAbcXyz", "username": "warga.threads", "fullName": "Andi",
            "isVerified": False, "text": "Sekolah rakyat dibuka @kawan", "likeCount": 12, "replyCount": 3,
            "repostCount": 2, "quoteCount": 0, "hashtags": ["SekolahRakyat"], "mentions": ["kawan"],
            "date": "2026-10-22T01:00:00Z", "url": "https://www.threads.net/@warga.threads/post/DAbcXyz",
            "sourceUsername": None, "searchQuery": "sekolah rakyat", **over}


@pytest.fixture
def fb_pages(monkeypatch):
    monkeypatch.setattr(apify, "FACEBOOK_PAGES", ("https://www.facebook.com/kemenkeuri",
                                                  "https://www.facebook.com/kompascom/"))


def test_new_platforms_inputs_carry_their_date_filter(fb_pages):
    x = apify.build_input("x", ["mbg", "karhutla"], 100, timedelta(days=7), NOW)
    assert x == {"searchTerms": ['"makan bergizi gratis" since:2026-10-16 until:2026-10-24',
                                 '"karhutla" since:2026-10-16 until:2026-10-24'],
                 "sort": "Latest", "maxItems": 100}
    yt = apify.build_input("youtube", ["mbg", "karhutla"], 100, timedelta(days=7), NOW)
    assert yt == {"searchQueries": ["makan bergizi gratis", "karhutla"], "maxResults": 50, "maxResultsShorts": 0,
                  "maxResultStreams": 0, "dateFilter": "week"}
    assert apify.build_input("youtube", ["mbg"], 10, timedelta(hours=24), NOW)["dateFilter"] == "today"
    assert apify.build_input("youtube", ["mbg"], 10, timedelta(hours=1), NOW)["dateFilter"] == "hour"
    assert apify.build_input("youtube", ["mbg"], 10, timedelta(days=30), NOW)["dateFilter"] == "month"
    th = apify.build_input("threads", ["mbg", "karhutla"], 100, timedelta(days=7), NOW)
    assert th == {"mode": "search", "searchQueries": ["makan bergizi gratis", "karhutla"], "maxPosts": 50,
                  "postedAfter": "2026-10-16T05:00:00+00:00"}
    fb = apify.build_input("facebook", ["mbg"], 100, timedelta(days=7), NOW)
    assert fb == {"startUrls": [{"url": "https://www.facebook.com/kemenkeuri"},
                                {"url": "https://www.facebook.com/kompascom/"}],
                  "resultsLimit": 50, "onlyPostsNewerThan": "2026-10-16", "captionText": False}


def test_threads_sends_at_most_20_queries(monkeypatch):
    keys = list(apify.ISSUES)[:16]
    assert len(apify.build_input("threads", keys, 500, timedelta(days=1), NOW)["searchQueries"]) == 16
    many = {f"k{i}": {"keywords": [f"kata{i}"]} for i in range(25)}
    monkeypatch.setattr(apify, "ISSUES", many)
    th = apify.build_input("threads", list(many), 500, timedelta(days=1), NOW)
    assert len(th["searchQueries"]) == 20 and th["maxPosts"] == 25


def test_facebook_refuses_without_reviewed_pages(monkeypatch):
    monkeypatch.setattr(apify, "FACEBOOK_PAGES", ())
    with pytest.raises(SystemExit, match="FACEBOOK_PAGES"):
        apify.build_input("facebook", ["mbg"], 10, timedelta(days=1), NOW)


def test_new_platform_estimates():
    assert apify.estimate_usd("youtube", 100) == 0.4 and apify.estimate_usd("youtube", 480) == 1.92
    assert apify.estimate_usd("threads", 100) == 0.3 and apify.estimate_usd("threads", 480) == 1.44
    assert apify.estimate_usd("facebook", 100) == 0.7 and apify.estimate_usd("facebook", 480) == 3.36
    # X: $0.016 per query + a per-tweet price that rises with the queries in the run.
    assert apify.estimate_usd("x", 100, 16) == 0.376 and apify.estimate_usd("x", 480, 16) == 0.832
    assert apify.estimate_usd("x", 100, 2) == 0.072 and apify.estimate_usd("x", 100, 8) == 0.208


def test_dry_run_x_prices_its_queries(unlocked, monkeypatch, capsys):
    monkeypatch.setattr(db, "connect", lambda *a: FakeCon())
    monkeypatch.setattr(httpx.Client, "send", lambda *a, **k: pytest.fail("HTTP dipanggil saat dry run"))
    assert cli.main(["apify", "--platform", "x", "--max-items", "100", "--since", "7d", "--dry-run"]) == 0
    out = json.loads(capsys.readouterr().out)
    assert out["actor"] == "apidojo~twitter-scraper-lite" and len(out["input"]["searchTerms"]) == 2
    assert out["estimated_usd"] == 0.072


def test_x_mapping_pseudonymises_and_uses_a_handle_free_url():
    row = apify.map_item("x", x_item(), KEY, KEYS, START, PROV)
    assert row["platform"] == "x" and row["external_id"] == "1850001"
    assert row["author_hash"] == pseudonymise("wargax", KEY) and row["author_handle"] is None
    assert not row["author_verified"]  # a paid blue check is not a verified institution
    assert row["url"] == "https://x.com/i/web/status/1850001"
    assert row["text"] == "MBG telat lagi hub #MBG #sekolah" and row["hashtags"] == ["mbg", "sekolah"]
    assert (row["likes"], row["comments"], row["shares"], row["views"]) == (40, 6, 9, 900)
    assert row["published_at"] == datetime(2026, 10, 22, 3, tzinfo=timezone.utc) and row["issue_key"] == "mbg"
    assert "wargax" not in json.dumps(row, default=str) and "Rina" not in json.dumps(row, default=str)
    gov = apify.map_item("x", x_item(author={"userName": "KemenkeuRI", "verifiedType": "Government"}),
                         KEY, KEYS, START, PROV)
    assert gov["author_handle"] == "KemenkeuRI" and gov["author_verified"]
    assert gov["url"] == "https://x.com/i/web/status/1850001"


def test_facebook_mapping_keeps_reviewed_pages_and_drops_citizen_urls(fb_pages):
    row = apify.map_item("facebook", fb_item(), KEY, KEYS, START, PROV)
    assert row["external_id"] == "9901" and row["author_handle"] == "kemenkeuri"
    assert row["url"] == "https://www.facebook.com/kemenkeuri/posts/9901" and row["issue_key"] == "karhutla"
    assert row["published_at"] == datetime.fromtimestamp(1792645200, timezone.utc)
    by_time = apify.map_item("facebook", fb_item(timestamp=None), KEY, KEYS, START, PROV)
    assert by_time["published_at"] == datetime(2026, 10, 22, 5, tzinfo=timezone.utc)  # "+0000" offset
    assert (row["likes"], row["comments"], row["shares"]) == (300, 20, 7)
    other = apify.map_item("facebook", fb_item(pageName="warga.fb", url="https://www.facebook.com/warga.fb/posts/1"),
                           KEY, KEYS, START, PROV)
    assert other["author_handle"] is None and other["url"] is None
    assert other["author_hash"] == pseudonymise("warga.fb", KEY)


def test_youtube_mapping():
    row = apify.map_item("youtube", yt_item(), KEY, KEYS, START, PROV)
    assert row["external_id"] == "abc123XYZ" and row["url"] == "https://www.youtube.com/watch?v=abc123XYZ"
    assert row["author_hash"] == pseudonymise("budivlog", KEY) and row["author_handle"] is None
    assert row["text"] == "Liputan MBG di Bogor Warga antre. Kontak , #MBG"
    assert row["hashtags"] == ["mbg"] and row["issue_key"] == "mbg"
    assert (row["likes"], row["comments"], row["shares"], row["views"]) == (210, 33, None, 5000)
    blob = json.dumps(row, default=str)
    assert "budivlog" not in blob and "Budi" not in blob and "warga@mail.com" not in blob
    # A channel without an @handle URL is keyed by its channel id.
    ch = apify.map_item("youtube", yt_item(channelUrl="https://www.youtube.com/channel/UC123"), KEY, KEYS, START, PROV)
    assert ch["author_hash"] == pseudonymise("UC123", KEY)


def test_threads_mapping():
    row = apify.map_item("threads", th_item(), KEY, KEYS, START, PROV)
    assert row["external_id"] == "3456" and row["author_handle"] is None
    assert row["url"] == "https://www.threads.net/t/DAbcXyz"  # no handle in a citizen's link
    assert row["text"] == "Sekolah rakyat dibuka" and row["hashtags"] == ["sekolahrakyat"]
    assert row["issue_key"] is None  # "sekolah-rakyat" is not among the active keys here
    assert (row["likes"], row["comments"], row["shares"]) == (12, 3, 2)
    pub = apify.map_item("threads", th_item(username="kemenkeuri", isVerified=True,
                                            url="https://www.threads.net/@kemenkeuri/post/DAbcXyz"),
                         KEY, KEYS, START, PROV)
    assert pub["author_handle"] == "kemenkeuri" and pub["url"] == "https://www.threads.net/@kemenkeuri/post/DAbcXyz"


@pytest.mark.parametrize("platform,item", [
    ("x", x_item(createdAt="Wed Oct 01 00:00:00 +0000 2026")),
    ("facebook", fb_item(timestamp=None, time="2026-10-01T00:00:00+0000")),
    ("youtube", yt_item(date="2026-10-01T00:00:00.000Z")),
    ("threads", th_item(date="2026-10-01T00:00:00Z")),
])
def test_new_platforms_drop_items_before_the_window(fb_pages, platform, item):
    assert apify.map_item(platform, item, KEY, KEYS, START, PROV) is None


@pytest.mark.parametrize("platform,item,secrets", [
    ("x", x_item(), ("wargax", "Rina", "temanku", "profilePicture", "pbs/x.jpg")),
    ("facebook", fb_item(pageName="warga.fb", url="https://www.facebook.com/warga.fb/posts/1"),
     ("warga.fb", "Kementerian", "100064", "fb/p.jpg")),
    ("youtube", yt_item(), ("budivlog", "Budi", "tetangga", '"comments":', "ytimg", "channelUrl")),
    ("threads", th_item(), ("warga.threads", "Andi", "kawan", "mentions")),
])
def test_new_platform_raw_files_are_minimised_and_pseudonymised(tmp_path, fb_pages, platform, item, secrets):
    line = apify.persist(platform, "r9", [item], NOW, KEY, tmp_path).read_text()
    assert all(s not in line for s in secrets), [s for s in secrets if s in line]
    assert json.loads(line)["authorMeta"]["name"].startswith("w_")


def test_reviewed_facebook_page_keeps_its_name_in_the_raw_file(tmp_path, fb_pages):
    rec = json.loads(apify.persist("facebook", "r9", [fb_item()], NOW, KEY, tmp_path).read_text())
    assert rec["authorMeta"] == {"name": "kemenkeuri", "verified": False}


def test_fetch_caps_x_charge_by_its_queries():
    calls = []
    payload = {"searchTerms": ["a", "b"], "sort": "Latest", "maxItems": 100}
    apify.fetch(apify_mock(calls, [x_item()]), "x", payload, 100, "tok-secret")
    assert calls[0].url.path == "/v2/acts/apidojo~twitter-scraper-lite/runs"
    assert calls[0].url.params["maxTotalChargeUsd"] == "0.5"  # estimate 0.072 is below Apify's $0.50 minimum


def test_fetch_keeps_an_estimate_above_the_apify_minimum():
    calls = []
    apify.fetch(apify_mock(calls, [tiktok_item()]), "tiktok", {"x": 1}, 500, "tok-secret")
    assert calls[0].url.params["maxTotalChargeUsd"] == "2.005"

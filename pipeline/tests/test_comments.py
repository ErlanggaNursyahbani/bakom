"""PRS comment collector: settings, plan (allocation, caps, cost), item mapping, pseudonymisation, mocked HTTP.
No test reaches Apify."""
import json
from datetime import UTC, datetime, timedelta

import httpx
import psycopg
import pytest
from psycopg.rows import dict_row

from bakom_pipeline import cli, comments, db
from bakom_pipeline.config import env
from bakom_pipeline.privacy import pseudonymise

KEY = "test-key-not-a-secret-but-32-bytes-long"
NOW = datetime(2026, 10, 26, 0, tzinfo=UTC)
CFG = {**comments.DEFAULTS, "enabled": True}


def post(pid, platform="tiktok", issue="mbg", n_comments=100, ext=None, url=None, author="w_author"):
    return {"id": pid, "platform": platform, "external_id": ext or f"7{pid:03d}", "url": url, "issue_key": issue,
            "author_hash": author, "comments": n_comments, "interactions": 0, "published_at": NOW}


class FakeCon:
    def __init__(self, value=None, missing=False):
        self.value, self.missing = value, missing

    def transaction(self):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def execute(self, *_a, **_k):
        if self.missing:
            raise psycopg.errors.UndefinedTable("relation settings does not exist")
        return self

    def fetchone(self):
        return {"value": self.value} if self.value is not None else None

    def close(self):
        pass


# ------------------------------------------------------------------------------------------------- settings


def test_settings_default_off_and_merge_the_row():
    assert comments.load_settings(FakeCon())["enabled"] is False
    assert comments.load_settings(FakeCon(missing=True)) == comments.DEFAULTS
    got = comments.load_settings(FakeCon({"enabled": True, "per_issue": 50, "platforms": ["x", "myspace", "tiktok"]}))
    assert got["enabled"] is True and got["per_issue"] == 50 and got["per_post"] == 20 and got["max_usd_day"] == 8.0
    assert got["platforms"] == ["x", "tiktok"]
    assert comments.load_settings(FakeCon({"enabled": "true"}))["enabled"] is False  # only a real true switches it on


# ------------------------------------------------------------------------------------------------- plan


def test_allocate_honours_per_issue_per_post_and_the_posts_own_count():
    posts = [post(i) for i in range(1, 13)] + [post(20, n_comments=5, issue="karhutla"),
                                              post(21, n_comments=None, issue="karhutla"),
                                              post(22, n_comments=0, issue="karhutla")]
    got = comments.allocate(posts, CFG)
    mbg = [p for p in got if p["issue_key"] == "mbg"]
    assert len(mbg) == 10 and all(p["n"] == 20 for p in mbg) and sum(p["n"] for p in mbg) == 200
    assert [(p["id"], p["n"]) for p in got if p["issue_key"] == "karhutla"] == [(20, 5), (21, 20)]
    small = comments.allocate([post(1), post(2), post(3)], {**CFG, "per_issue": 45})
    assert [p["n"] for p in small] == [20, 20, 5]


def test_targets_never_need_a_citizen_handle():
    assert comments.target("tiktok", post(1, url="https://www.tiktok.com/embed/v2/7001")) == \
        "https://www.tiktok.com/@_/video/7001"
    assert comments.target("tiktok", post(1, url="https://www.tiktok.com/@kemenkes/video/7001")).endswith("/7001")
    assert comments.target("youtube", post(1, "youtube", ext="abcXYZ")) == "https://www.youtube.com/watch?v=abcXYZ"
    assert comments.target("x", post(1, "x", ext="185")) == "conversation_id:185"
    assert comments.target("threads", post(1, "threads", url="https://www.threads.net/t/DAbc")) == \
        "https://www.threads.net/t/DAbc"
    assert comments.target("facebook", post(1, "facebook", url=None)) is None  # citizen Facebook link dropped
    assert comments.allocate([post(1, "facebook")], CFG) == []


def test_estimates_follow_the_bronze_prices():
    p20 = lambda platform, k: [{**post(i, platform), "n": 20} for i in range(k)]
    assert comments.estimate_usd("tiktok", p20("tiktok", 10)) == 0.2
    assert comments.estimate_usd("instagram", p20("instagram", 10)) == 0.46
    assert comments.estimate_usd("youtube", p20("youtube", 10)) == 0.3
    assert comments.estimate_usd("threads", p20("threads", 10)) == 0.53  # $0.005 start + 10 x 21 items x $0.0025
    assert comments.estimate_usd("x", p20("x", 5)) == 0.122  # 5 x $0.016 + 5 x 21 x $0.0004 (tier 1)
    assert comments.estimate_usd("x", p20("x", 6)) == pytest.approx(6 * 0.016 + 6 * 21 * 0.0008)
    assert comments.estimate_usd("facebook", p20("facebook", 1)) == 0.041
    # max_replies is at least 10, plus the paid original_post row; a post's own small count still bounds it
    assert comments.max_items("threads", [{**post(1, "threads", n_comments=None), "n": 3}]) == 11
    assert comments.max_items("threads", [{**post(1, "threads", n_comments=2), "n": 2}]) == 3 + 1


def test_chunks_and_inputs_per_platform():
    tt = [{**post(i, url=None), "n": 20, "target": f"u{i}"} for i in range(3)] + \
         [{**post(9), "n": 5, "target": "u9"}]
    runs = comments.chunks("tiktok", tt)
    assert [[p["id"] for p in r] for r in runs] == [[0, 1, 2, 9]]
    assert comments.build_input("tiktok", runs[0]) == {"postURLs": ["u0", "u1", "u2", "u9"], "commentsPerPost": 20,
                                                       "maxRepliesPerComment": 0}
    assert comments.max_items("tiktok", runs[0]) == 80  # the run's limit applies to every post in it
    few = [{**post(1, n_comments=4), "n": 4}, {**post(2, n_comments=None), "n": 20}, {**post(3), "n": 20}]
    assert comments.max_items("tiktok", few) == 5 + 20 + 20  # its own count + 25 %, else the limit
    assert [len(r) for r in comments.chunks("tiktok", [{**post(i), "n": 1} for i in range(201)])] == [67, 67, 67]
    xs = [{**post(i, "x"), "n": 20 - i, "target": f"conversation_id:{i}"} for i in range(7)]
    xr = comments.chunks("x", xs)
    assert [len(r) for r in xr] == [4, 3]
    assert comments.build_input("x", xr[1]) == {"searchTerms": ["conversation_id:4", "conversation_id:5",
                                                                "conversation_id:6"],
                                                "sort": "Latest", "maxItems": 16 + 1 + 15 + 1 + 14 + 1,
                                                "includeSearchTerms": True}
    th = [{**post(i, "threads"), "n": 4, "target": f"https://www.threads.net/t/C{i}"} for i in range(25)]
    assert [len(r) for r in comments.chunks("threads", th)] == [13, 12]
    assert comments.build_input("threads", th[:1]) == {"post_urls": [{"url": "https://www.threads.net/t/C0"}],
                                                       "max_replies": 10, "include_nested_replies": False}
    yt = comments.build_input("youtube", [{**post(1, "youtube"), "n": 20, "target": "https://y/1"}])
    assert yt == {"startUrls": [{"url": "https://y/1"}], "maxComments": 20, "sortCommentsBy": "TOP_COMMENTS"}
    ig = comments.build_input("instagram", [{**post(1, "instagram"), "n": 7, "target": "https://www.instagram.com/p/C1/"}])
    assert ig == {"directUrls": ["https://www.instagram.com/p/C1/"], "resultsLimit": 7, "includeNestedComments": False}


@pytest.fixture
def fake_posts(monkeypatch):
    posts = ([post(i, "tiktok", f"isu{i % 19}") for i in range(19 * 6)]
             + [post(500 + i, "youtube", f"isu{i % 19}", ext=f"yt{i}") for i in range(19 * 4)])
    monkeypatch.setattr(comments, "candidates", lambda con, as_of, platforms: [
        p for p in sorted(posts, key=lambda p: (p["issue_key"], p["platform"] != "tiktok")) if p["platform"] in platforms])
    return posts


def test_plan_counts_comments_and_cost_and_stops_at_the_daily_cap(fake_posts):
    p = comments.plan(None, NOW, CFG, spent=0.0)
    assert p["issues"] == 19 and p["comments"] == 19 * 200 and p["posts"] == 19 * 10
    assert p["by_platform"]["tiktok"] == {"posts": 114, "comments": 2280, "runs": 2, "estimated_usd": 2.28}
    assert p["by_platform"]["youtube"]["comments"] == 1520 and p["estimated_usd"] == pytest.approx(2.28 + 2.28)
    assert all(r["within_budget"] for r in p["runs"]) and p["skipped_over_budget"] == 0
    tight = comments.plan(None, NOW, {**CFG, "max_usd_day": 2.0}, spent=0.5)
    assert [r["within_budget"] for r in tight["runs"]] == [True] + [False] * (len(tight["runs"]) - 1)  # stops there
    assert tight["committed_usd"] <= 1.5
    for r in p["runs"]:
        assert r["cap_usd"] >= r["estimated_usd"] and r["cap_usd"] >= comments.ACTORS[r["platform"]]["min_cap_usd"]
    assert '"posts":' not in json.dumps(comments.summary(p)["runs"][0])


# ------------------------------------------------------------------------------------------------- mapping


def tt_comment(**over):
    return {"cid": "c1", "text": "Setuju @tetangga hub 08123456789", "createTimeISO": "2026-10-25T03:00:00.000Z",
            "diggCount": 4, "uniqueId": "wargabiasa", "uid": "99", "avatarThumbnail": "https://p16/a.jpg",
            "repliesToId": None, "videoWebUrl": "https://www.tiktok.com/@kreator/video/7001", **over}


def run_posts(platform, *ps):
    return [{**p, "n": 20, "target": comments.target(platform, p)} for p in ps]


def test_tiktok_comments_are_pseudonymised_and_tied_to_their_post():
    posts = run_posts("tiktok", post(1, ext="7001"), post(2, ext="7002", author=pseudonymise("kreator2", KEY)))
    items = [tt_comment(), tt_comment(cid="c2", uniqueId="kreator2", videoWebUrl="https://www.tiktok.com/@k/video/7002"),
             tt_comment(cid="c3", videoWebUrl="https://www.tiktok.com/@k/video/9999"), tt_comment()]
    rows = comments.map_items("tiktok", items, posts, KEY, {"apify_run_id": "r1"}, NOW)
    assert [(r["external_id"], r["post_id"]) for r in rows] == [("c1", 1), ("c2", 2)]  # unknown post and repeat dropped
    r = rows[0]
    assert r["author_hash"] == pseudonymise("wargabiasa", KEY) and "wargabiasa" not in json.dumps(r, default=str)
    assert r["text"] == "Setuju hub" and r["likes"] == 4 and r["issue_key"] == "mbg"
    assert r["published_at"] == datetime(2026, 10, 25, 3, tzinfo=UTC) and r["provenance"]["apify_run_id"] == "r1"
    assert rows[1]["provenance"]["by_post_author"] is True and r["provenance"]["by_post_author"] is False


def test_other_platforms_map_their_own_fields():
    ig = comments.map_items("instagram", [
        {"id": "i1", "text": "Mantap", "timestamp": "2026-10-25T01:00:00Z", "likesCount": 2, "ownerUsername": "a",
         "owner": {"is_verified": True, "username": "a"}, "postUrl": "https://www.instagram.com/p/C2/"},
        {"error": "not_found", "postUrl": "https://www.instagram.com/p/C1/"}],
        run_posts("instagram", post(1, "instagram", url="https://www.instagram.com/p/C1/"),
                  post(2, "instagram", url="https://www.instagram.com/p/C2/")), KEY, {}, NOW)
    assert [(r["external_id"], r["post_id"], r["provenance"]["author_verified"]) for r in ig] == [("i1", 2, True)]
    yt = comments.map_items("youtube", [
        {"cid": "y1", "comment": "Bagus", "publishedTimeText": "3 days ago", "voteCount": 9, "author": "@budi",
         "videoId": "v2", "authorIsChannelOwner": True}],
        run_posts("youtube", post(1, "youtube", ext="v1"), post(2, "youtube", ext="v2")), KEY, {}, NOW)
    assert yt[0]["post_id"] == 2 and yt[0]["published_at"] == NOW - timedelta(days=3)
    assert yt[0]["provenance"]["by_post_author"] and yt[0]["provenance"]["published_approx"]
    th = comments.map_items("threads", [
        {"item_type": "original_post", "post_code": "DA1", "source_post_url": "https://www.threads.net/t/DA1"},
        {"item_type": "reply", "reply_id": "t1", "text_content": "Tolak", "created_at": "2026-10-25T02:00:00Z",
         "like_count": 1, "author_username": "x", "author_is_verified": False,
         "source_post_url": "https://www.threads.net/t/DA1"}],
        run_posts("threads", post(1, "threads", url="https://www.threads.net/t/DA1"),
                  post(2, "threads", url="https://www.threads.net/t/DA2")), KEY, {}, NOW)
    assert [(r["external_id"], r["post_id"]) for r in th] == [("t1", 1)]  # the original_post row is not a comment
    x = comments.map_items("x", [
        {"id": "185", "text": "root", "searchTerm": "conversation_id:185", "author": {"userName": "kreator"}},
        {"id": "186", "text": "@kreator setuju", "createdAt": "Sun Oct 25 03:00:00 +0000 2026", "likeCount": 3,
         "searchTerm": "conversation_id:185", "author": {"userName": "warga", "isBlueVerified": True},
         "inReplyToId": "185"}],
        run_posts("x", post(1, "x", ext="185"), post(2, "x", ext="190")), KEY, {}, NOW)
    assert [(r["external_id"], r["post_id"], r["text"]) for r in x] == [("186", 1, "setuju")]  # root tweet dropped
    assert x[0]["provenance"]["author_verified"] is False and x[0]["provenance"]["parent_id"] == "185"


def test_raw_file_is_minimised_and_pseudonymised(tmp_path):
    path = comments.persist("tiktok", "r1", [tt_comment()], NOW, KEY, tmp_path)
    assert path == tmp_path / "apify" / "comments-tiktok" / "2026-10-26_r1.jsonl"
    rec = json.loads(path.read_text())
    text = json.dumps(rec)
    assert "wargabiasa" not in text and "tetangga" not in text and "avatar" not in text and "uid" not in rec
    assert rec["author"]["name"] == pseudonymise("wargabiasa", KEY) and rec["post"] == "7001"


# ------------------------------------------------------------------------------------------------- run (mocked HTTP)


def apify_mock(calls, items, status="SUCCEEDED"):
    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        assert req.headers["authorization"] == "Bearer tok-secret" and "tok-secret" not in str(req.url)
        if req.method == "POST":
            return httpx.Response(201, json={"data": {"id": "run1", "status": status, "defaultDatasetId": "ds1"}})
        return httpx.Response(200, json=items)

    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture
def no_db(monkeypatch):
    stored, tracked = [], []
    monkeypatch.setattr(comments, "env", lambda name: KEY)
    monkeypatch.setattr(comments, "upsert", lambda con, rows: stored.extend(rows) or len(rows))
    monkeypatch.setattr(db, "source_ok", lambda *a: None)
    monkeypatch.setattr(db, "source_error", lambda *a: None)
    monkeypatch.setattr(db, "alive", lambda con: con)

    def track(con, flow, meta, body):
        tracked.append(meta)
        return {"flow": flow, "status": "ok", **body()}

    monkeypatch.setattr(db, "track", track)
    return stored, tracked


def test_run_caps_each_actor_run_and_records_committed_spend(no_db, fake_posts, monkeypatch, tmp_path):
    stored, tracked = no_db
    monkeypatch.setattr(comments, "spent_today", lambda con, now=None: sum(m["committed_usd"] for m in tracked))
    p = comments.plan(None, NOW, {**CFG, "platforms": ["tiktok"], "per_issue": 20}, spent=0.0)
    calls = []
    out = comments.run(None, p, "tok-secret", apify_mock(calls, [tt_comment(videoWebUrl="https://www.tiktok.com/@k/video/7000")]),
                       tmp_path)
    assert [r["status"] for r in out] == ["ok"] and len(stored) == 1
    start = calls[0]
    assert start.url.path == "/v2/acts/clockworks~tiktok-comments-scraper/runs"
    assert start.url.params["maxTotalChargeUsd"] == str(p["runs"][0]["cap_usd"]) and start.url.params["maxItems"] == "380"
    assert json.loads(start.content)["commentsPerPost"] == 20 and len(json.loads(start.content)["postURLs"]) == 19
    assert tracked[0]["committed_usd"] == 0.38 and tracked[0]["platform"] == "tiktok"  # the cap while it runs
    assert out[0]["committed_usd"] == 0.001  # then what the dataset says was charged (1 comment)


def test_run_stops_before_a_run_that_would_pass_max_usd_day(no_db, fake_posts, monkeypatch, tmp_path):
    monkeypatch.setattr(comments, "spent_today", lambda con, now=None: 7.9)
    p = comments.plan(None, NOW, CFG, spent=0.0)
    client = httpx.Client(transport=httpx.MockTransport(lambda r: pytest.fail("HTTP padahal batas harian habis")))
    out = comments.run(None, p, "tok-secret", client, tmp_path)
    assert out == [{"flow": "comments", "status": "skipped", "platform": "tiktok", "reason": "max_usd_day",
                    "spent_today_usd": 7.9}]


def test_run_refuses_without_hmac_key_before_any_http(monkeypatch, tmp_path):
    monkeypatch.setattr(comments, "env", lambda name: "")
    client = httpx.Client(transport=httpx.MockTransport(lambda r: pytest.fail("HTTP tanpa kunci HMAC")))
    with pytest.raises(RuntimeError, match="CITIZEN_HMAC_KEY"):
        comments.run(None, {"runs": [{"platform": "tiktok"}], "max_usd_day": 8}, "tok-secret", client, tmp_path)


# ------------------------------------------------------------------------------------------------- CLI


@pytest.fixture
def no_http(monkeypatch):
    monkeypatch.setattr(httpx.Client, "send", lambda *a, **k: pytest.fail("HTTP dipanggil"))
    monkeypatch.setattr(comments, "run", lambda *a, **k: pytest.fail("run dipanggil"))


def test_cli_disabled_logs_and_exits_0_without_http_or_token(no_http, monkeypatch, caplog):
    monkeypatch.delenv("BAKOM_APIFY_ENABLED", raising=False)
    monkeypatch.delenv("APIFY_TOKEN", raising=False)
    monkeypatch.setattr(db, "connect", lambda *a: FakeCon())  # no settings row: the default is off
    monkeypatch.setattr(comments, "plan", lambda *a, **k: pytest.fail("rencana dibuat padahal nonaktif"))
    with caplog.at_level("INFO"):
        assert cli.main(["comments"]) == 0
    assert "PRS komentar nonaktif" in caplog.text


def test_cli_dry_run_prints_the_plan_without_http(no_http, fake_posts, monkeypatch, capsys):
    monkeypatch.delenv("APIFY_TOKEN", raising=False)
    monkeypatch.setenv("CITIZEN_HMAC_KEY", KEY)
    monkeypatch.setattr(db, "connect", lambda *a: FakeCon())
    monkeypatch.setattr(comments, "spent_today", lambda con, now=None: 0.0)
    assert cli.main(["comments", "--dry-run", "--as-of", "2026-10-26T07:00"]) == 0
    out = json.loads(capsys.readouterr().out)
    assert out["dry_run"] and out["as_of"] == "2026-10-26T07:00:00+07:00" and out["settings"]["enabled"] is False
    assert out["comments"] == 19 * 200 and set(out["by_platform"]) == {"tiktok", "youtube"}
    assert out["runs"][0]["n_posts"] and "input" not in out["runs"][0]


def test_cli_enabled_still_needs_the_apify_lock(no_http, monkeypatch):
    monkeypatch.delenv("BAKOM_APIFY_ENABLED", raising=False)
    monkeypatch.setattr(db, "connect", lambda *a: FakeCon({"enabled": True}))
    with pytest.raises(SystemExit, match="terkunci"):
        cli.main(["comments"])


# ------------------------------------------------------------------------------------------------- DB (bakom_test)

URL = env("TEST_DATABASE_URL")


@pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL tidak diset")
def test_candidates_spend_and_upsert_against_the_schema():
    try:
        con = psycopg.connect(URL, row_factory=dict_row, connect_timeout=3)
    except psycopg.OperationalError as exc:
        pytest.skip(f"bakom_test tidak terjangkau: {exc}")
    try:
        assert comments.load_settings(con)["enabled"] is False  # migration 026's default row
        con.execute("insert into issues (key, name, active) values ('zz-prs', 'ZZ', true) on conflict (key) do update"
                    " set active = true")
        ids = [con.execute(
            """insert into social_posts (platform, external_id, text, author_hash, published_at, comments, likes,
                 issue_key, provenance) values ('tiktok', %s, 't', 'w_a', %s, %s, 1, 'zz-prs', '{}') returning id""",
            (f"zz-{n}", NOW - timedelta(hours=h), c)).fetchone()["id"] for n, (h, c) in enumerate([(2, 5), (3, 50), (60, 99)])]
        got = [p for p in comments.candidates(con, NOW, ["tiktok"]) if p["issue_key"] == "zz-prs"]
        assert [p["id"] for p in got] == [ids[1], ids[0]]  # by comments; the 60 h old post is out of the window
        row = {"post_id": ids[1], "platform": "tiktok", "external_id": "zz-c1", "text": "x", "author_hash": "w_b",
               "likes": 1, "published_at": NOW, "issue_key": "zz-prs", "provenance": {"apify_run_id": "r1"}}
        assert comments.upsert(con, [row]) == 1
        con.execute("""update social_comments set stance = -0.5, provenance = provenance || '{"label": {"class": "K"}}'
                       where external_id = 'zz-c1'""")
        assert comments.upsert(con, [{**row, "likes": 7, "provenance": {"apify_run_id": "r2"}}]) == 0
        c = con.execute("select likes, stance, provenance from social_comments where external_id = 'zz-c1'").fetchone()
        assert c["likes"] == 7 and float(c["stance"]) == -0.5
        assert c["provenance"] == {"apify_run_id": "r2", "label": {"class": "K"}}
        assert [p["id"] for p in comments.candidates(con, NOW, ["tiktok"]) if p["issue_key"] == "zz-prs"] == [ids[0]]
        con.execute("insert into pipeline_runs (flow, status, meta) values ('comments', 'failed', '{\"committed_usd\": 1.25}')")
        assert comments.spent_today(con) >= 1.25
    finally:
        con.rollback()
        con.close()

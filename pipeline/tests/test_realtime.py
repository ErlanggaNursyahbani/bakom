from datetime import datetime, timedelta, timezone

import httpx
import pytest

from bakom_pipeline import cli, flows, ingest, label, realtime, score
from bakom_pipeline.config import WIB
from bakom_pipeline.sources import rss

FEED_A, FEED_B = "https://a.example/rss", "https://b.example/rss"


def _server(fixture_bytes, seen):
    """FEED_A has ETag "v1" and answers 304 to it; FEED_B has no validators and always answers 200."""
    def handler(request):
        seen.append((str(request.url), request.headers.get("if-none-match")))
        if str(request.url) == FEED_A:
            if request.headers.get("if-none-match") == '"v1"':
                return httpx.Response(304, headers={"etag": '"v1"'})
            return httpx.Response(200, content=fixture_bytes("feed.xml"),
                                  headers={"etag": '"v1"', "last-modified": "Wed, 21 Oct 2026 03:00:00 GMT"})
        return httpx.Response(200, content=fixture_bytes("feed.xml"))
    return httpx.Client(transport=httpx.MockTransport(handler))


def test_fetch_feed_sends_validators_and_returns_none_on_304(fixture_bytes):
    seen = []
    http = _server(fixture_bytes, seen)
    body, got = rss.fetch_feed(http, FEED_A)
    assert body and got == ('"v1"', "Wed, 21 Oct 2026 03:00:00 GMT")
    body, again = rss.fetch_feed(http, FEED_A, *got)
    assert body is None and again == got and seen[-1] == (FEED_A, '"v1"')
    assert rss.fetch(http, FEED_B)  # plain fetch is unconditional


def test_pull_rss_reports_304_and_keeps_validators(fixture_bytes, tmp_path, monkeypatch):
    monkeypatch.setattr(rss, "FEEDS", [("a", "A", FEED_A, "id"), ("b", "B", FEED_B, "id")])
    seen = []
    http = _server(fixture_bytes, seen)
    rows, status, validators = ingest.pull_rss(http, timedelta(days=3650), tmp_path)
    assert set(status) == {"rss:a", "rss:b"} and all(isinstance(v, int) for v in status.values())
    assert len(rows) == 4 and set(validators) == {FEED_A}  # 2 dated rows per feed; B sends no validators
    realtime.save_validators(tmp_path, validators)
    assert realtime.load_validators(tmp_path) == {FEED_A: ['"v1"', "Wed, 21 Oct 2026 03:00:00 GMT"]}

    rows, status, validators = ingest.pull_rss(http, timedelta(days=3650), tmp_path, realtime.load_validators(tmp_path))
    assert status["rss:a"] is None and isinstance(status["rss:b"], int)  # A unchanged: 304, nothing parsed
    assert len(rows) == 2 and FEED_A in validators


def test_load_validators_survives_missing_or_broken_file(tmp_path):
    assert realtime.load_validators(tmp_path) == {}
    (tmp_path / realtime.VALIDATORS_FILE).write_text("{kaput")
    assert realtime.load_validators(tmp_path) == {}


class _Con:
    def __init__(self, urls):
        self.urls = urls

    def execute(self, sql, params=()):
        rows = [{"url": u} for u in params[0] if u in self.urls]
        return type("R", (), {"fetchall": lambda _self: rows})()


def test_new_only_drops_known_urls():
    rows = [{"url": "https://x/1"}, {"url": "https://x/2"}]
    assert realtime.new_only(_Con({"https://x/1"}), rows) == [{"url": "https://x/2"}]
    assert realtime.new_only(_Con(set()), []) == []


def test_nothing_new_skips_label_and_score(monkeypatch):
    calls = []
    monkeypatch.setattr(label, "run", lambda con, **k: calls.append("label") or {"rows_in": 0, "rows_out": 0})
    monkeypatch.setattr(score, "run", lambda con, **k: calls.append(("score", k.get("as_of"))) or {"rows_in": 0, "rows_out": 0})
    assert cli.label_and_score(None, {}, new=0) == [] and calls == []
    out = cli.label_and_score(None, {}, new=3)
    assert [r["flow"] for r in out] == ["label", "score"] and calls == ["label", ("score", None)]
    calls.clear()
    as_of = datetime(2026, 10, 22, tzinfo=timezone.utc)
    out = cli.label_and_score(None, {}, new=0, as_of=as_of)  # the freeze scores even without new articles
    assert [r["flow"] for r in out] == ["freeze"] and calls == [("score", as_of)]


def test_recent_query_asks_for_the_last_hour():
    assert realtime.recent_query(["makan bergizi gratis", "mbg"]) == '"makan bergizi gratis" OR mbg when:1h'


def test_schedules_from_env(monkeypatch):
    monkeypatch.delenv("BAKOM_RSS_INTERVAL_MIN", raising=False)
    monkeypatch.delenv("BAKOM_SEARCH_INTERVAL_MIN", raising=False)
    assert flows.schedules() == {"realtime": "*/5 * * * *", "sources-15m": "*/15 * * * *",
                                 "daily-freeze": "0 7 * * *", "retention": "30 2 * * *"}
    monkeypatch.setenv("BAKOM_RSS_INTERVAL_MIN", "10")
    monkeypatch.setenv("BAKOM_SEARCH_INTERVAL_MIN", "30")
    crons = flows.schedules()
    assert crons["realtime"] == "*/10 * * * *" and crons["sources-15m"] == "*/30 * * * *"
    for bad in ("0", "60", "5m", "-1"):
        monkeypatch.setenv("BAKOM_RSS_INTERVAL_MIN", bad)
        with pytest.raises(SystemExit, match="BAKOM_RSS_INTERVAL_MIN"):
            flows.schedules()


def _wib(day, hour, minute=0, second=0):
    return datetime(2026, 10, day, hour, minute, second, tzinfo=WIB)


def test_edition_date_rolls_over_after_07_wib():
    assert score.edition_date(_wib(22, 0, 30)) == "2026-10-22"
    assert score.edition_date(_wib(22, 6, 59)) == "2026-10-22"
    assert score.edition_date(_wib(22, 7)) == "2026-10-22"          # the freeze's as_of closes edition 22
    assert score.edition_date(_wib(22, 7, 0, 1)) == "2026-10-23"    # later runs build the next edition
    assert score.edition_date(_wib(22, 23, 55)) == "2026-10-23"
    assert score.edition_date(datetime(2026, 10, 22, 0, tzinfo=timezone.utc)) == "2026-10-22"  # 07:00 WIB in UTC


def test_freeze_as_of_is_the_latest_07_wib():
    assert score.freeze_as_of(_wib(22, 7, 0, 3)) == _wib(22, 7)
    assert score.freeze_as_of(_wib(22, 7)) == _wib(22, 7)
    assert score.freeze_as_of(_wib(22, 6, 59)) == _wib(21, 7)
    as_of = score.freeze_as_of(_wib(22, 18))
    assert score.edition_date(as_of) == "2026-10-22" and as_of - timedelta(hours=24) == _wib(21, 7)

import os
import time
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from bakom_pipeline import ingest
from bakom_pipeline.sources import gdelt, rss


def test_rss_parse_and_rows(fixture_bytes):
    items = rss.parse(fixture_bytes("feed.xml"))
    assert len(items) == 3
    rows = [rss.to_row(i, "contoh", "Contoh", "id", "2026-10-21T08:00:00+00:00") for i in items]
    first, undated, empty = rows
    assert first["url"] == "https://www.example.co.id/berita/1/mbg-jangkau"
    assert first["published_at"] == datetime(2026, 10, 21, 3, tzinfo=timezone.utc)
    assert first["source"] == "pipeline:rss" and first["raw_id"] == first["url"]
    assert "@warga" not in first["snippet"] and "0812" not in first["snippet"]
    assert "makan bergizi gratis" in first["snippet"]
    assert undated["published_at"] == datetime(2026, 10, 20, 5, tzinfo=timezone.utc)
    assert empty is None


def test_rss_parse_rejects_non_feed():
    with pytest.raises(ValueError):
        rss.parse(b"<html><body>404 Not Found</body></html>")


def test_build_query_and_timespan():
    assert gdelt.build_query(["kabut asap", "karhutla"]) == '("kabut asap" OR karhutla) sourcecountry:indonesia'
    assert gdelt.build_query(["sekolah rakyat"]) == '"sekolah rakyat" sourcecountry:indonesia'
    assert gdelt.timespan(24 * 3600) == "24h"
    assert gdelt.timespan(90 * 60) == "90min"
    assert gdelt.timespan(60) == "15min"


def test_gdelt_rows_map_domain_to_outlet(fixture_json):
    arts = fixture_json("gdelt_artlist.json")["articles"]
    names = ingest.outlet_by_domain()
    kompas, globe = (gdelt.to_row(a, "karhutla", names, "t") for a in arts)
    assert kompas["outlet"] == "Kompas" and kompas["lang"] == "id"
    assert kompas["published_at"] == datetime(2026, 10, 21, 3, 15, tzinfo=timezone.utc)
    assert kompas["provenance"]["gdelt_issues"] == ["karhutla"]
    assert globe["outlet"] == "Jakarta Globe" and globe["lang"] == "en"


def test_gdelt_client_spaces_calls_and_retries_rate_limit(fixture_json):
    bodies = ["Please limit requests to one every 5 seconds", httpx.Response(200, json=fixture_json("gdelt_timeline.json"))]
    seen = []

    def handler(request):
        seen.append(request.url.params)
        body = bodies.pop(0)
        return body if isinstance(body, httpx.Response) else httpx.Response(200, text=body)

    sleeps, now = [], [100.0]
    client = gdelt.Client(httpx.Client(transport=httpx.MockTransport(handler)),
                          sleep=lambda s: (sleeps.append(s), now.__setitem__(0, now[0] + s)), clock=lambda: now[0])
    points = client.timeline("karhutla sourcecountry:indonesia")
    assert [p["value"] for p in points] == [3, 7]
    assert seen[0]["mode"] == "timelinevolraw" and seen[0]["format"] == "json"
    assert sleeps[0] == gdelt.RATE_LIMIT_WAIT_S  # retried after the plain-text notice
    assert len(seen) == 2


def test_gdelt_client_backs_off_on_429_then_blocks():
    calls = []
    http = httpx.Client(transport=httpx.MockTransport(lambda r: calls.append(1) or httpx.Response(429, text="slow down")))
    sleeps = []
    client = gdelt.Client(http, sleep=sleeps.append)
    with pytest.raises(RuntimeError, match="GDELT"):
        client.artlist("x", "24h")
    assert len(calls) == gdelt.ATTEMPTS
    assert [s for s in sleeps if s >= gdelt.RATE_LIMIT_WAIT_S] == [15.0, 30.0, 60.0, 120.0]
    with pytest.raises(RuntimeError, match="dilewati"):
        client.timeline("x")
    assert len(calls) == gdelt.ATTEMPTS  # blocked: no further request


def test_gdelt_pace_file_spaces_calls_across_processes(tmp_path):
    """`run` and `search` are separate processes on one IP: the shared pace file makes the second wait."""
    pace = tmp_path / gdelt.PACE_FILE
    http = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, text="")))
    pace.touch()
    os.utime(pace, (time.time() - 60, time.time() - 60))  # last call a minute ago: no wait
    first, second = [], []
    gdelt.Client(http, sleep=first.append, pace_file=pace).artlist("x", "24h")
    gdelt.Client(http, sleep=second.append, pace_file=pace).artlist("x", "24h")  # a new client = another process
    assert first == []
    assert len(second) == 1 and gdelt.MIN_INTERVAL_S - 2 < second[0] <= gdelt.MIN_INTERVAL_S


def test_gdelt_empty_body_means_no_match():
    client = gdelt.Client(httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, text=""))),
                          sleep=lambda s: None)
    assert client.artlist("x", "24h") == []


def test_persist_and_prune_raw(tmp_path):
    ts = datetime(2026, 10, 21, 1, tzinfo=timezone.utc)
    ingest.persist_raw("rss", [{"a": 1}, {"a": 2}], ts, tmp_path)
    ingest.persist_raw("rss", [{"a": 3}], ts, tmp_path)
    path = tmp_path / "rss" / "2026-10-21.jsonl"
    assert len(path.read_text().splitlines()) == 3
    old = tmp_path / "gdelt" / "2026-09-01.jsonl"
    old.parent.mkdir()
    old.write_text("{}\n")
    assert ingest.prune_raw(tmp_path, keep_days=30, today="2026-10-21") == 1
    assert path.exists() and not old.exists()


def test_ingest_dry_run_end_to_end(monkeypatch, tmp_path, fixture_bytes, fixture_json):
    monkeypatch.setattr(rss, "FEEDS", [("ok", "Contoh", "https://ok.example/rss", "id"),
                                       ("bad", "Mati", "https://bad.example/rss", "id")])

    def handler(request):
        if request.url.host == "ok.example":
            return httpx.Response(200, content=fixture_bytes("feed.xml"))
        if request.url.host == "bad.example":
            return httpx.Response(403)
        mode = request.url.params["mode"]
        if request.url.params["query"].startswith("(karhutla"):
            name = "gdelt_artlist.json" if mode == "artlist" else "gdelt_timeline.json"
            return httpx.Response(200, json=fixture_json(name))
        return httpx.Response(500)

    http = httpx.Client(transport=httpx.MockTransport(handler))
    client = gdelt.Client(http, sleep=lambda s: None)
    out = ingest.run(None, timedelta(days=3650), ["karhutla", "mbg"], raw_dir=tmp_path, http=http, gdelt_client=client)
    assert out["rows_out"] == 0  # dry run: nothing written
    assert out["unique"] == 4  # 2 feed items with a title + 2 GDELT articles
    assert out["series_points"] == 2
    assert out["sources_failed"] == ["rss:bad", "gdelt"] and len(out["gdelt_errors"]) == 1
    assert {p.parent.name for p in tmp_path.glob("*/*.jsonl")} == {"rss", "gdelt"}


def test_rss_fetch_follows_same_site_redirects_only():
    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.host == "news.detik.com":
            return httpx.Response(301, headers={"location": "https://www.detik.com/rss"})
        if req.url.path == "/evil":
            return httpx.Response(302, headers={"location": "http://web:3000/api/health"})
        return httpx.Response(200, content=b"<rss/>")

    http = httpx.Client(transport=httpx.MockTransport(handler))
    assert rss.fetch(http, "https://news.detik.com/rss") == b"<rss/>"
    with pytest.raises(ValueError, match="host lain"):
        rss.fetch(http, "https://www.detik.com/evil")
    assert rss.site("www.rri.co.id") == "rri.co.id" and rss.site("katadata.co.id") == "katadata.co.id"
    assert rss.site("feeds.bbci.co.uk") == "bbci.co.uk" and rss.site("rss.tempo.co") == "tempo.co"


def test_rss_fetch_caps_the_body(monkeypatch):
    monkeypatch.setattr(rss, "MAX_FEED_BYTES", 10)
    http = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, content=b"x" * 50)))
    with pytest.raises(ValueError, match="lebih dari"):
        rss.fetch(http, "https://news.detik.com/rss")

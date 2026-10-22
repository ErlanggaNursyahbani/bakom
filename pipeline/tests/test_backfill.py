from datetime import date, datetime, timezone

import httpx
import pytest

from bakom_pipeline import backfill, ingest, score
from bakom_pipeline.config import WIB
from bakom_pipeline.sources import gdelt, rss

TODAY = date(2026, 10, 22)


def test_gnews_query_has_after_before_and_quoted_phrases():
    q = backfill.gnews_query(["makan bergizi gratis", "mbg"], date(2026, 10, 15))
    assert q == '"makan bergizi gratis" OR mbg after:2026-10-15 before:2026-10-16'
    url = backfill.gnews_url(q)
    assert url.startswith("https://news.google.com/rss/search?q=")
    assert "after%3A2026-10-15+before%3A2026-10-16" in url and url.endswith("&hl=id&gl=ID&ceid=ID%3Aid")


def test_edition_windows_are_07_to_07_wib():
    wins = backfill.edition_windows(TODAY, 7)
    assert [d for d, _, _ in wins] == [f"2026-10-{n}" for n in range(15, 22)]
    d, start, end = wins[0]
    assert start == datetime(2026, 10, 14, 0, tzinfo=timezone.utc)  # 14 Oct 07:00 WIB
    assert end == datetime(2026, 10, 15, 0, tzinfo=timezone.utc)
    assert end.astimezone(WIB).hour == 7 and score.edition_date(end) == d
    assert backfill.pull_days(TODAY, 7) == [date(2026, 10, n) for n in range(14, 22)]
    s, e = backfill.day_window(date(2026, 10, 14))
    assert gdelt.span(None, (s, e)) == {"startdatetime": "20261013170000", "enddatetime": "20261014170000"}
    assert gdelt.span("24h", None) == {"timespan": "24h"}


def test_gnews_rows_keep_redirect_and_publisher(fixture_bytes):
    items = rss.parse(fixture_bytes("gnews.xml"))
    names = ingest.outlet_by_domain()
    detik, ombudsman = (backfill.gnews_row(i, "mbg", names, "t") for i in items)
    assert detik["url"] == "https://news.google.com/rss/articles/CBMiugFBVV95cUxOTXF1a18y"
    assert detik["title"] == "Sudah 789 Anak Keracunan MBG, BGN Diminta Evaluasi"
    assert detik["outlet"] == "Detik" and detik["source"] == "pipeline:gnews" and detik["snippet"] is None
    assert detik["published_at"] == datetime(2026, 10, 15, 8, 54, 42, tzinfo=timezone.utc)
    assert detik["provenance"]["gnews_link"].endswith("?oc=5")
    assert detik["provenance"]["source_domain"] == "detik.com" and detik["provenance"]["gnews_issues"] == ["mbg"]
    assert ombudsman["outlet"] == "Ombudsman Republik Indonesia"


def test_drop_seen_titles_only_drops_gnews_duplicates():
    rows = [{"title": "A", "outlet": "Detik", "source": "pipeline:gdelt"},
            {"title": "a", "outlet": "detik", "source": "pipeline:gnews"},
            {"title": "B", "outlet": "Tempo", "source": "pipeline:gnews"},
            {"title": "C", "outlet": "Viva", "source": "pipeline:gnews"}]
    out = backfill.drop_seen_titles(rows, {("c", "viva")})
    assert [r["title"] for r in out] == ["A", "B"]


def test_fetch_gnews_backs_off_on_429_then_succeeds(fixture_bytes):
    answers = [httpx.Response(429), httpx.Response(503), httpx.Response(200, content=fixture_bytes("gnews.xml"))]
    http = httpx.Client(transport=httpx.MockTransport(lambda req: answers.pop(0)))
    sleeps = []
    body = backfill.fetch_gnews(http, "https://news.google.com/rss/search?q=x", sleep=sleeps.append)
    assert len(rss.parse(body)) == 2 and sleeps == [5.0, 10.0]
    http = httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(404)))
    with pytest.raises(httpx.HTTPStatusError):
        backfill.fetch_gnews(http, "https://news.google.com/rss/search?q=x", sleep=sleeps.append)


class FakeCon:
    """Answers score.run's edition lookup from `editions`; nothing else is queried once inputs are stubbed."""

    def __init__(self, editions):
        self.editions = editions

    def execute(self, sql, params=()):
        row = {"provenance": self.editions[params[0]]} if params and params[0] in self.editions else None
        return type("R", (), {"fetchone": lambda _self: row})()


def _inputs(n=40):
    stats = {f"i{k}": {"articles": n, "outlets": 5, "n_lab": 0, "n_kontra": 0, "n_pro": 0} for k in range(6)}
    return {"windows": [{"issues": stats, "articles": 6 * n, "outlets": 30}], "gdelt": {}, "prev": {},
            "cfg": score.DEFAULT_CFG, "cal": score.DEFAULT_CAL, "cal_version": 1, "window_articles": 6 * n}


def test_score_run_is_driven_by_as_of(monkeypatch):
    seen, written = [], []
    monkeypatch.setattr(score, "load_inputs", lambda con, as_of: seen.append(as_of) or _inputs())
    monkeypatch.setattr(score, "write", lambda con, date, as_of, rows, inputs, sources, quiet: written.append(
        (date, as_of, sources)))
    _, _, as_of = backfill.edition_windows(TODAY, 3)[0]
    out = score.run(FakeCon({}), as_of=as_of, sources=backfill.SOURCES)
    assert seen == [as_of] and out["edition"] == "2026-10-19" and out["skipped"] is None
    assert written == [("2026-10-19", as_of, backfill.SOURCES)]
    assert score.window_label(as_of.replace(day=18), as_of, backfill.SOURCES) == \
        "18 Okt 07.00 – 19 Okt 07.00 WIB · pipeline RSS + GDELT + Google News"


def test_curated_edition_is_skipped_even_with_enough_data(monkeypatch):
    written = []
    monkeypatch.setattr(score, "load_inputs", lambda con, as_of: _inputs())
    monkeypatch.setattr(score, "write", lambda *a: written.append(a))
    _, _, as_of = next(w for w in backfill.edition_windows(TODAY, 7) if w[0] == "2026-10-20")
    con = FakeCon({"2026-10-20": {"pdf": "Daily_Brief.pdf", "page": 2}})
    out = score.run(con, as_of=as_of)
    assert written == [] and "bukan buatan pipeline" in out["skipped"]
    _, _, as_of = next(w for w in backfill.edition_windows(TODAY, 7) if w[0] == "2026-10-21")
    out = score.run(FakeCon({"2026-10-21": {"pipeline": "score"}}), as_of=as_of)
    assert out["skipped"] is None and len(written) == 1


def test_thin_window_is_skipped_with_reason(monkeypatch):
    monkeypatch.setattr(score, "load_inputs", lambda con, as_of: _inputs(n=10))
    _, _, as_of = backfill.edition_windows(TODAY, 1)[0]
    out = score.run(FakeCon({}), as_of=as_of)
    assert out["rows_out"] == 0 and "60 artikel pipeline dalam 24 jam" in out["skipped"]


def test_timeline_chunks_are_7_days_back_to_the_baseline():
    chunks = backfill.timeline_chunks(backfill.pull_days(TODAY, 7))
    assert all(e - s == backfill.TIMELINE_CHUNK for s, e in chunks)
    assert chunks[0][1] == datetime(2026, 10, 21, 17, tzinfo=timezone.utc)  # end of 21 Oct WIB
    assert chunks[-1][0] <= datetime(2026, 10, 6, 17, tzinfo=timezone.utc)  # 7 days before 14 Oct WIB


def test_is_hourly_rejects_daily_buckets():
    hourly = [{"date": "20261015T000000Z"}, {"date": "20261015T010000Z"}, {"date": "20261015T030000Z"}]
    daily = [{"date": "20261015T000000Z"}, {"date": "20261016T000000Z"}]
    assert backfill.is_hourly(hourly) and not backfill.is_hourly(daily) and backfill.is_hourly(daily[:1])


def test_rescore_all_rescores_each_pipeline_edition_quietly_at_its_own_window(monkeypatch):
    class Con:
        def execute(self, *_a):
            return self

        def fetchall(self):
            return [{"date": date(2026, 10, 22), "as_of": datetime(2026, 10, 22, 8, 37, tzinfo=WIB)},  # rolling, pre-07:00 rule
                    {"date": date(2026, 10, 23), "as_of": datetime(2026, 10, 22, 9, 53, tzinfo=WIB)}]

    seen = []
    monkeypatch.setattr(score, "run", lambda con, as_of, quiet: seen.append((as_of, quiet)) or
                        {"rows_out": 1, "skipped": None, "preview": [{"tier": "red"}, {"tier": "grey"}]})
    out = score.rescore_all(Con())
    assert seen == [(datetime(2026, 10, 22, 7, tzinfo=WIB), True), (datetime(2026, 10, 22, 9, 53, tzinfo=WIB), True)]
    assert out["rows_out"] == 2 and out["editions"][0]["tiers"] == {"red": 1, "gold": 0, "grey": 1}

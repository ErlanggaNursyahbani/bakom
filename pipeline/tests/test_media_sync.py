"""reports/media_sync.py: /media dashboard rows from the Media Summary numbers. Pure row building always; the writes
against bakom_test inside one transaction that is always rolled back (skipped without TEST_DATABASE_URL)."""
from datetime import date, datetime, time, timedelta

import psycopg
import pytest
from psycopg.rows import dict_row

from bakom_pipeline import cli
from bakom_pipeline.config import WIB, env
from bakom_pipeline.reports import build_media as bm
from bakom_pipeline.reports import clusters as cl
from bakom_pipeline.reports import media_sync as ms

D = date(2030, 1, 10)


def art(day: date, sentiment: str | None, issue: str = "mbg", outlet: str = "Antara", title: str = "MBG di sekolah",
        hour: int = 1) -> dict:
    a = {"title": title, "snippet": "", "outlet": outlet, "sentiment": sentiment, "issue_key": issue, "lang": "id",
         "url": None, "published_at": datetime.combine(day, time(hour), WIB)}
    a["cluster"] = cl.media_cluster(issue, title)
    return a


def ctx(kind: str, every: list[dict], posts: list[dict] = ()) -> dict:
    cfg = bm.CFG[kind]
    days = [D - timedelta(days=cfg["days"] - 1 - i) for i in range(cfg["days"])]
    start = datetime.combine(D, time(7), WIB) - timedelta(hours=cfg["focus_h"])
    rows = [a for a in every if a["published_at"] > start]
    return {"kind": kind, "cfg": cfg, "day": D, "days": days, "period": "8–10 Jan 2030", "rows": rows, "every": every,
            "posts_7d": list(posts), "clusters": bm._clusters(rows, kind, {})}


def test_rows_media_clusters_outlets_and_series():
    every = [art(D, "positif", title="MBG sukses", outlet="Antara"), art(D, "negatif", title="MBG telat", outlet="Detik"),
             art(D, "positif", outlet="Antara"), art(D, None, issue="karhutla", title="Karhutla Riau", outlet="Antara"),
             art(D - timedelta(days=3), "negatif"), art(D - timedelta(days=2), None)]
    r = ms.rows(ctx("media", every))
    mbg = next(c for c in r["clusters"] if c["key"] == "makan-bergizi-gratis")
    assert mbg["scope"] == "umum" and mbg["issue_key"] == "mbg" and mbg["score"] == 33 and mbg["share_pct"] == 75.0
    assert mbg["positive_narrative"] == "MBG sukses (Antara)" and mbg["critical_narrative"] == "MBG telat (Detik)"
    assert mbg["window"] == "8–10 Jan 2030 (48 jam), berita daring"
    assert mbg["provenance"].obj == {"pipeline": "media-sync", "report": "media", "n": 3, "labelled": 3, "pos": 2, "neu": 0, "neg": 1}
    karhutla = next(c for c in r["clusters"] if c["key"] == "karhutla-bencana")
    assert karhutla["score"] is None and karhutla["positive_narrative"] is None  # nothing labelled: no score, no 0
    assert [(o["outlet"], o["volume_rank"], o["articles"], o["score"]) for o in r["outlets"]] == [
        ("Antara", 1, 3, 100), ("Detik", 2, 1, -100)]
    assert r["outlets"][0]["note"] == "Klaster terbanyak: Makan Bergizi Gratis (67%), Karhutla & Bencana (33%)."
    assert r["outlets"][1]["note"].endswith("Paling negatif: Makan Bergizi Gratis (1 berita negatif).")
    # score only on days with a labelled article; volume on days with articles
    assert r["series"] == [("ms-score-narasi-harian", D - timedelta(days=3), -100), ("ms-score-narasi-harian", D, 33),
                           ("ms-volume-berita-harian", D - timedelta(days=3), 1),
                           ("ms-volume-berita-harian", D - timedelta(days=2), 1), ("ms-volume-berita-harian", D, 4)]


def test_rows_mbg_uses_scope_mbg_and_social_volume():
    every = [{**art(D, "positif"), "cluster": cl.mbg_cluster("MBG di sekolah")}]
    posts = [{"published_at": datetime.combine(D - timedelta(days=1), time(9), WIB)}] * 2
    r = ms.rows(ctx("mbg", every, posts))
    assert [(c["key"], c["scope"], c["issue_key"], c["score"]) for c in r["clusters"]] == [
        ("mbg-sekolah-penerima-pjj", "mbg", "mbg", 100)]
    assert r["clusters"][0]["window"] == "8–10 Jan 2030, berita daring MBG/BGN"
    assert r["series"] == [("mbg-score-narasi-harian", D, 100), ("mbg-volume-medsos-harian", D - timedelta(days=1), 2)]


def test_media_sync_needs_exactly_one_of_date_or_days():
    for argv in (["media-sync"], ["media-sync", "--date", "2026-10-21", "--days", "3"], ["media-sync", "--days", "31"]):
        with pytest.raises(SystemExit):
            cli.main(argv)


def test_media_sync_skips_without_the_run_lock(monkeypatch):
    monkeypatch.setattr(cli, "take_lock", lambda con, wait_s=0: False)
    assert cli.media_sync_locked(object(), ["2026-10-21"], ("media",)) == [
        {"flow": "media-sync", "status": "failed", "error": "kunci run dipegang proses lain"}]


# ---------------------------------------------------------------------------- writes on bakom_test

URL = env("TEST_DATABASE_URL")
END = datetime.combine(D, time(7), WIB)


@pytest.fixture
def con():
    if not URL:
        pytest.skip("TEST_DATABASE_URL tidak diset")
    try:
        c = psycopg.connect(URL, row_factory=dict_row, connect_timeout=3)
    except psycopg.OperationalError as exc:
        pytest.skip(f"bakom_test tidak terjangkau: {exc}")
    if not c.execute("select 1 from issues where key = 'mbg' and active").fetchone():
        pytest.skip("bakom_test tanpa daftar isu")
    for n, (title, sent) in enumerate([("MBG sukses di sekolah", "positif"), ("Keracunan MBG di sekolah", "negatif"),
                                       ("MBG di sekolah", "positif")]):
        c.execute("""insert into articles (url, title, outlet, published_at, lang, sentiment, issue_key, source, provenance)
                     values (%s, %s, %s, %s, 'id', %s, 'mbg', 'pipeline:rss', '{}')""",
                  (f"https://uji.example/ms{n}", title, "Detik" if n % 2 else "Antara", END - timedelta(hours=n + 1), sent))
    c.execute("insert into editions (date, as_of, provenance) values (%s, %s, '{\"pipeline\": \"score\"}')", (D, END))
    yield c
    c.rollback()
    c.close()


def table(con, name: str, scope: str = "umum") -> list[dict]:
    return con.execute(f"select * from {name} where edition_date = %s and scope = %s order by 2", (D, scope)).fetchall()


def point(con, key: str, day: date):
    return con.execute("select value, provenance from series where series_key = %s and ts = %s",
                       (key, datetime.combine(day, time(0), WIB))).fetchone()


def test_sync_writes_pipeline_edition_and_reruns_idempotently(con):
    first = ms.sync(con, D)
    assert first["media"]["clusters"] >= 1 and first["mbg"]["outlet_stats"] == 2
    cluster = next(r for r in table(con, "clusters") if r["key"] == "makan-bergizi-gratis")
    assert cluster["score"] == 33 and cluster["provenance"]["pipeline"] == "media-sync"
    assert [r["outlet"] for r in table(con, "outlet_stats", "mbg")] == ["Antara", "Detik"]
    assert point(con, "ms-score-narasi-harian", D)["value"] == 33 and point(con, "ms-volume-berita-harian", D)["value"] == 3
    assert con.execute("select unit from series_meta where series_key = 'ms-volume-berita-harian'").fetchone()["unit"] == "berita"

    assert ms.sync(con, D) == first  # rerun replaces its own rows
    assert len(table(con, "clusters")) == first["media"]["clusters"]


def test_sync_never_touches_curated_rows(con):
    # curated series point on a timeline day (seed: provenance null) and a curated cluster on the same edition and scope
    con.execute("insert into series (series_key, ts, value) values ('ms-score-narasi-harian', %s, 11)",
                (datetime.combine(D, time(0), WIB),))
    con.execute("""insert into clusters (edition_date, key, name, scope, score, provenance)
                   values (%s, 'kurasi', 'Klaster kurasi', 'mbg', 5, '{"pdf": "Media_Summary_MBG.pdf", "page": 5}')""", (D,))
    out = ms.sync(con, D)
    assert point(con, "ms-score-narasi-harian", D) == {"value": 11, "provenance": None}
    assert out["mbg"]["clusters"] == "dilewati: ada baris kurasi" and [r["key"] for r in table(con, "clusters", "mbg")] == ["kurasi"]
    assert out["mbg"]["outlet_stats"] == 2  # outlets of that scope have no curated row: written

    # a curated edition (no 'pipeline' in its provenance) gets nothing at all
    con.execute("update editions set provenance = '{\"pdf\": \"Daily_Brief.pdf\"}' where date = %s", (D,))
    con.execute("delete from clusters where edition_date = %s and provenance ? 'pipeline'", (D,))
    assert ms.sync(con, D)["skipped"] == ms.SKIP
    assert [r["key"] for r in table(con, "clusters")] == []

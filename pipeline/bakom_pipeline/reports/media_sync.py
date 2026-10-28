"""Dashboard rows for /media from the Media Summary numbers (build_media.context): per edition D and scope
(media -> 'umum', mbg -> 'mbg') the `clusters` and `outlet_stats` rows, plus the daily `series` points of the
report's timeline (Score Narasi Positif and volume per WIB day; day D only up to D 07.00 WIB, like the PDF).

Curated data is never touched: nothing is written for an edition the pipeline did not create (editions.provenance
without 'pipeline', e.g. 19/20 Okt); a scope that already has a curated cluster/outlet row on D is left as is; a
series point is only replaced when the pipeline wrote it (series.provenance ? 'pipeline', migration 022). The
pipeline's own rows are replaced on every run, so a rerun is idempotent. All writes of one date share one transaction.
"""
from collections import Counter
from datetime import date, datetime, time

import psycopg
from psycopg.types.json import Jsonb

from ..config import WIB
from . import build_common as b
from . import build_media as bm

KINDS = ("media", "mbg")
SCOPE = {"media": "umum", "mbg": "mbg"}
SERIES = {"media": ("ms-score-narasi-harian", "ms-volume-berita-harian"),
          "mbg": ("mbg-score-narasi-harian", "mbg-volume-medsos-harian")}
OUTLETS = 20  # outlets per scope, most articles first (the curated editions list 17-19)
TAG = "media-sync"
SKIP = "bukan edisi pipeline (kurasi atau belum ada)"
VOLUME_META = ("ms-volume-berita-harian", "Volume berita harian, berita daring (Media Summary)", "berita",
               "Hitungan pipeline: berita pemerintah per hari WIB; hari edisi hanya sampai 07.00 WIB.")


def _prov(kind: str, c: dict | None = None) -> Jsonb:
    counts = {k: c[k] for k in ("n", "labelled", "pos", "neu", "neg")} if c else {}
    return Jsonb({"pipeline": TAG, "report": kind, **counts})


def _outlet_note(o: dict, word: str) -> str:
    per = Counter(a["cluster"]["name"] for a in o["rows"]).most_common(2)
    neg = Counter(a["cluster"]["name"] for a in o["rows"] if a["sentiment"] == "negatif").most_common(1)
    note = f"{word} terbanyak: " + ", ".join(f"{k} ({round(100 * n / o['n'])}%)" for k, n in per) + "."
    return note + (f" Paling negatif: {neg[0][0]} ({neg[0][1]} berita negatif)." if neg else "")


def rows(ctx: dict) -> dict:
    """The rows for edition ctx['day'] (pure). Scores are None without labelled articles; a series day with no
    labelled article (score) or no item (volume) gets no point, so the chart shows a gap instead of a made-up 0."""
    kind, days = ctx["kind"], ctx["days"]
    scope = SCOPE[kind]
    window = f"{ctx['period']} ({ctx['cfg']['focus_h']} jam), berita daring" if kind == "media" \
        else f"{ctx['period']}, berita daring MBG/BGN"
    clusters = []
    for c in ctx["clusters"]:
        top = Counter(a["issue_key"] for a in c["rows"] if a["issue_key"]).most_common(1)
        issue = "mbg" if kind == "mbg" else top[0][0] if top else None
        clusters.append({"key": c["key"], "name": c["label"], "scope": scope, "issue_key": issue, "window": window,
                         "share_pct": c["porsi"], "score": b.score(c["counts"]),
                         "positive_narrative": _nn(bm._headline(c["rows"], "positif")),
                         "critical_narrative": _nn(bm._headline(c["rows"], "negatif")), "provenance": _prov(kind, c["counts"])})
    outlets = [{"outlet": o["name"], "scope": scope, "articles": o["n"], "score": b.score(o["counts"]), "volume_rank": k,
                "note": _outlet_note(o, ctx["cfg"]["word"]), "provenance": _prov(kind, o["counts"])}
               for k, o in enumerate(bm._outlets(ctx)[:OUTLETS], 1)]
    score_key, volume_key = SERIES[kind]
    per_day = b.daily(ctx["every"], days)
    if kind == "media":
        volume = [c["n"] for c in per_day]
    else:  # MBG social posts per WIB day (Apify), as the PDF's social page counts them
        posted = Counter(p["published_at"].astimezone(WIB).date() for p in ctx["posts_7d"])
        volume = [posted[d] for d in days]
    series = [(score_key, d, b.score(c)) for d, c in zip(days, per_day) if c["labelled"]]
    series += [(volume_key, d, v) for d, v in zip(days, volume) if v]
    return {"clusters": clusters, "outlets": outlets, "series": series}


def _nn(headline: str) -> str | None:
    return None if headline == "-" else headline


def owned(con: psycopg.Connection, day: date) -> bool:
    """True when edition `day` exists and was created by the pipeline (never a curated edition)."""
    r = con.execute("select provenance ? 'pipeline' as owned from editions where date = %s", (day,)).fetchone()
    return bool(r and r["owned"])


def _replace(con, table: str, day: date, scope: str, items: list[dict]) -> int | str:
    """Replace the pipeline's rows of (day, scope) in clusters / outlet_stats; skip when a curated row is there."""
    # table and column names are code constants (callers pass "clusters"/"outlet_stats"); values are bound.
    where = "edition_date = %s and scope = %s"
    if con.execute(f"select 1 from {table} where {where} and not coalesce(provenance ? 'pipeline', false) limit 1",  # nosemgrep: python.sqlalchemy.security.sqlalchemy-execute-raw-query.sqlalchemy-execute-raw-query
                   (day, scope)).fetchone():
        return "dilewati: ada baris kurasi"
    con.execute(f"delete from {table} where {where}", (day, scope))  # nosemgrep: python.sqlalchemy.security.sqlalchemy-execute-raw-query.sqlalchemy-execute-raw-query
    for r in items:
        if table == "outlet_stats":
            con.execute("insert into media_outlets (name) values (%s) on conflict do nothing", (r["outlet"],))
        cols = ", ".join(f'"{c}"' for c in r)
        con.execute(f"insert into {table} (edition_date, {cols}) values (%s{', %s' * len(r)})", (day, *r.values()))  # nosemgrep: python.sqlalchemy.security.sqlalchemy-execute-raw-query.sqlalchemy-execute-raw-query
    return len(items)


def write(con: psycopg.Connection, day: date, built: dict[str, dict]) -> dict:
    """Write rows() of each kind for edition `day` in one transaction. Returns the counts per kind."""
    out: dict = {"date": day.isoformat()}
    with con.transaction():
        if not owned(con, day):
            return {**out, "rows_in": 0, "rows_out": 0, "skipped": SKIP}
        n = 0
        for kind, data in built.items():
            scope = SCOPE[kind]
            res = {"clusters": _replace(con, "clusters", day, scope, data["clusters"]),
                   "outlet_stats": _replace(con, "outlet_stats", day, scope, data["outlets"]), "series": 0}
            if kind == "media":
                con.execute("""insert into series_meta (series_key, label, unit, note, provenance)
                               values (%s, %s, %s, %s, %s) on conflict (series_key) do nothing""",
                            (*VOLUME_META, _prov(kind)))
            for key, d, value in data["series"]:
                res["series"] += con.execute(
                    """insert into series (series_key, ts, value, provenance) values (%s, %s, %s, %s)
                       on conflict (series_key, ts) do update set value = excluded.value, provenance = excluded.provenance
                       where series.provenance ? 'pipeline'""",
                    (key, datetime.combine(d, time(0), WIB), value, _prov(kind))).rowcount
            n += sum(v for v in res.values() if isinstance(v, int))
            out[kind] = res
    return {**out, "rows_in": n, "rows_out": n}


def sync(con: psycopg.Connection, day: str | date, kinds: tuple[str, ...] = KINDS) -> dict:
    """Build the report context of each kind for edition `day` and write its dashboard rows (one transaction)."""
    day = b.as_day(day)
    if not owned(con, day):  # write() checks again inside its transaction; this only skips the reads
        return {"date": day.isoformat(), "rows_in": 0, "rows_out": 0, "skipped": SKIP}
    return write(con, day, {k: rows(bm.context(con, day, k)) for k in kinds})

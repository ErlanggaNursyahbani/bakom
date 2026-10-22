"""python -m bakom_pipeline run [--since 24h] [--dry-run] [--steps ingest,label,score] | backfill [--days 7] [--dry-run]
| retention | status | serve"""
import argparse
import json
import logging
import os
import sys
from datetime import datetime

from . import backfill, db, ingest, label, retention, score
from .config import WIB, parse_since
from .issues import ISSUES

STEPS = ("ingest", "label", "score")
MAX_BACKFILL_DAYS = 30  # raw pulls are kept 30 days (docs/ops/klasifikasi-data.md)
# pg_try_advisory_lock key: one `run` at a time, so a slow hourly run is never overlapped by the next one
# (which would pay TypeSafe twice for the same rows).
RUN_LOCK_KEY = 4_206_943
log = logging.getLogger("bakom_pipeline")


def mark_stale_runs(con) -> int:
    """Close pipeline_runs rows left at 'running' by a run that was killed mid-step. Only safe while
    holding RUN_LOCK_KEY: then no other run of these steps can be in progress."""
    return con.execute(
        """update pipeline_runs set status = 'failed', finished_at = now(),
                  error = 'proses berhenti di tengah langkah (dimatikan atau crash)'
           where status = 'running' and flow = any(%s)""",
        ([*STEPS, "backfill"],),
    ).rowcount


def cmd_run(args: argparse.Namespace) -> int:
    since = parse_since(args.since)
    steps = [s.strip() for s in args.steps.split(",") if s.strip()]
    unknown = set(steps) - set(STEPS)
    if unknown:
        raise SystemExit(f"--steps tidak dikenal: {', '.join(sorted(unknown))}")
    con = db.connect()
    writer = None if args.dry_run else con  # dry run: reads only, no pipeline_runs rows
    meta = {"since": args.since, "dry_run": args.dry_run}
    results = []
    try:
        if not con.execute("select pg_try_advisory_lock(%s) as ok", (RUN_LOCK_KEY,)).fetchone()["ok"]:
            log.warning("run lain masih berjalan; run ini dilewati")
            return 0
        if writer is not None and (stale := mark_stale_runs(con)):
            log.warning("%s baris pipeline_runs yang macet di 'running' ditandai gagal", stale)
        if "ingest" in steps:
            # Hottest issues first, so a GDELT rate limit late in the run costs the least.
            keys = [r["key"] for r in con.execute(
                """select i.key from issues i where i.active order by (select s.vm from issue_snapshots s
                   where s.issue_key = i.key order by s.edition_date desc limit 1) desc nulls last, i.key"""
            ).fetchall() if r["key"] in ISSUES]
            results.append(db.track(writer, "ingest", meta, lambda: ingest.run(writer, since, keys)))
        if "label" in steps:
            results.append(db.track(writer, "label", meta, lambda: label.run(con, dry_run=args.dry_run, limit=args.limit)))
        if "score" in steps:
            results.append(db.track(writer, "score", meta, lambda: score.run(con, dry_run=args.dry_run)))
    finally:
        con.close()
    for r in results:
        log.info("%s: %s, masuk %s, keluar %s%s", r["flow"], r["status"], r.get("rows_in"), r.get("rows_out"),
                 f" ({r['error']})" if r.get("error") else "")
    print(json.dumps(results, indent=1, ensure_ascii=False, default=str))
    return 0 if all(r["status"] == "ok" for r in results) else 1


def cmd_backfill(args: argparse.Namespace) -> int:
    if not 1 <= args.days <= MAX_BACKFILL_DAYS:
        raise SystemExit(f"--days harus 1..{MAX_BACKFILL_DAYS}")
    con = db.connect()
    writer = None if args.dry_run else con
    today = datetime.now(WIB).date()
    meta = {"days": args.days, "today": today.isoformat(), "dry_run": args.dry_run}
    try:
        if not con.execute("select pg_try_advisory_lock(%s) as ok", (RUN_LOCK_KEY,)).fetchone()["ok"]:
            log.error("run lain masih berjalan; coba lagi setelah selesai")
            return 1
        if writer is not None and (stale := mark_stale_runs(con)):
            log.warning("%s baris pipeline_runs yang macet di 'running' ditandai gagal", stale)
        keys = [r["key"] for r in con.execute("select key from issues where active order by key").fetchall()
                if r["key"] in ISSUES]
        results = [
            db.track(writer, "backfill", {**meta, "step": "ingest"},
                     lambda: backfill.ingest(con, writer, keys, today, args.days)),
            db.track(writer, "backfill", {**meta, "step": "label"},
                     lambda: label.run(con, dry_run=args.dry_run, limit=args.limit)),
            db.track(writer, "backfill", {**meta, "step": "score"},
                     lambda: backfill.score_days(con, today, args.days, args.dry_run)),
        ]
    finally:
        con.close()
    print(json.dumps(results, indent=1, ensure_ascii=False, default=str))
    return 0 if all(r["status"] == "ok" for r in results) else 1


def cmd_retention(_args: argparse.Namespace) -> int:
    con = db.connect()
    try:
        result = db.track(con, "retention", {}, lambda: retention.run(con))
    finally:
        con.close()
    print(json.dumps(result, indent=1, ensure_ascii=False, default=str))
    return 0 if result["status"] == "ok" else 1


def cmd_serve(_args: argparse.Namespace) -> int:
    from .flows import serve_all  # Prefect is only needed here

    serve_all()
    return 0


def cmd_status(_args: argparse.Namespace) -> int:
    con = db.connect()
    try:
        out = {
            "runs": con.execute(
                """select distinct on (flow) flow, status, started_at, finished_at, rows_in, rows_out, error
                   from pipeline_runs order by flow, started_at desc""").fetchall(),
            "sources": con.execute(
                "select source, last_ok_at, last_error_at, last_error, items_24h from source_status order by source"
            ).fetchall(),
            "articles": con.execute(
                """select source, count(*) as n,
                          count(*) filter (where provenance->'label' is not null) as labelled,
                          count(*) filter (where provenance->'label'->>'model' = 'stub') as stub,
                          count(*) filter (where issue_key is not null) as with_issue,
                          max(published_at) as newest
                   from articles group by source order by source""").fetchall(),
            "pipeline_editions": con.execute(
                """select e.date, e.as_of, count(s.issue_key) as issues from editions e
                   left join issue_snapshots s on s.edition_date = e.date
                   where e.provenance ? 'pipeline' group by e.date, e.as_of order by e.date desc limit 5"""
            ).fetchall(),
            "typesafe_key": bool(os.environ.get("TYPESAFE_API_KEY")),
        }
    finally:
        con.close()
    print(json.dumps(out, indent=1, ensure_ascii=False, default=str))
    return 0


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stderr)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    ap = argparse.ArgumentParser(prog="bakom_pipeline", description="Bakom COMINT: ingest -> label -> score")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="jalankan ingest -> label -> score")
    r.add_argument("--since", default="24h", help="jendela tarik sumber, mis. 24h, 3d, 90m (default 24h)")
    r.add_argument("--dry-run", action="store_true", help="tarik sumber dan hitung, tanpa menulis ke DB")
    r.add_argument("--steps", default=",".join(STEPS), help="subset langkah, mis. label,score")
    r.add_argument("--limit", type=int, default=2000, help="maks. artikel yang dilabel per run")
    r.set_defaults(func=cmd_run)
    b = sub.add_parser("backfill", help="isi N hari terakhir dari Google News + GDELT, satu edisi per hari (07.00 WIB)")
    b.add_argument("--days", type=int, default=7, help="jumlah edisi ke belakang, tanpa hari ini (default 7)")
    b.add_argument("--dry-run", action="store_true", help="tarik sumber dan hitung, tanpa menulis ke DB")
    b.add_argument("--limit", type=int, default=20000, help="maks. artikel yang dilabel")
    b.set_defaults(func=cmd_backfill)
    s = sub.add_parser("status", help="ringkasan run, sumber, artikel")
    s.set_defaults(func=cmd_status)
    sub.add_parser("retention", help="hapus sesi kedaluwarsa, percobaan login > 90 hari, berkas mentah lama").set_defaults(
        func=cmd_retention)
    sub.add_parser("serve", help="Prefect 3 runner: pipeline tiap jam, retensi harian (WIB)").set_defaults(func=cmd_serve)
    args = ap.parse_args(argv)
    return args.func(args)

"""python -m bakom_pipeline run [--since 24h] [--dry-run] [--steps ingest,discover,label,score] | backfill [--days 7] [--dry-run]
| discover [--dry-run] [--as-of ISO] [--no-claude]  (new issues from the news, see discover.py)
| rescore [--dry-run] | label-oneshot FILE [--dry-run] | realtime | search | freeze | retention | status | serve
| apify --platform tiktok|instagram|x|facebook|youtube|threads --max-items N [--since 24h] [--dry-run]  (locked, see apify.py)
| comments [--dry-run] [--as-of ISO]  (PRS comments via Apify, off unless settings prs_comments.enabled, see comments.py)
| report --kind daily|media|mbg|daily_lite|media_v2|pejabat [--date YYYY-MM-DD] [--issue KEY] [--fixture PATH] [--out DIR] [--store] [--html-only]
| media-sync (--date YYYY-MM-DD | --days N) [--kind media|mbg]   (/media dashboard rows, see reports/media_sync.py)
| worker [--once]"""
import argparse
import json
import logging
import os
import sys
import time
from datetime import date, datetime, timedelta

import psycopg

from . import apify, backfill, comments, db, discover, ingest, label, realtime, retention, score
from .config import WIB, now_utc, parse_since
from .issues import ISSUES, load_issues

STEPS = ("ingest", "discover", "label", "score")
# Inside `run` (the 30-minute feed) discovery is throttled to one successful run per DISCOVER_EVERY: it costs one
# `claude -p` call, and new issues build up over hours, not minutes. `discover` on its own (daily runner) always runs.
DISCOVER_EVERY = timedelta(hours=6)
MAX_SEARCH_ISSUES = 24
MAX_BACKFILL_DAYS = 30  # raw pulls are kept 30 days (docs/ops/klasifikasi-data.md)
# pg_try_advisory_lock key: one `run` at a time, so a slow hourly run is never overlapped by the next one
# (which would pay TypeSafe twice for the same rows).
RUN_LOCK_KEY = 4_206_943
SEARCH_LOCK_WAIT_S = 4 * 60   # search pulls first, then waits this long for a realtime run to finish
FREEZE_LOCK_WAIT_S = 10 * 60
LOCKED_FLOWS = [*STEPS, "backfill", "search", "freeze", "rescore", "label-oneshot", "media-sync"]  # every flow that only writes while holding RUN_LOCK_KEY
log = logging.getLogger("bakom_pipeline")


def take_lock(con, wait_s: float = 0, sleep=time.sleep) -> bool:
    """RUN_LOCK_KEY for this session (released when the connection closes), waiting up to wait_s."""
    deadline = time.monotonic() + wait_s
    while not con.execute("select pg_try_advisory_lock(%s) as ok", (RUN_LOCK_KEY,)).fetchone()["ok"]:
        if time.monotonic() >= deadline:
            return False
        sleep(5)
    return True


def hot_issue_keys(con) -> list[str]:
    """Active issues, hottest first, so a GDELT rate limit late in the run costs the least. Discovered issues get
    search queries too, up to MAX_SEARCH_ISSUES in all (GDELT paces each query 10 s)."""
    load_issues(con)
    return [r["key"] for r in con.execute(
        """select i.key from issues i where i.active order by (select s.vm from issue_snapshots s
           where s.issue_key = i.key order by s.edition_date desc limit 1) desc nulls last, i.key"""
    ).fetchall() if r["key"] in ISSUES][:MAX_SEARCH_ISSUES]


def report(results: list[dict]) -> int:
    for r in results:
        log.info("%s: %s, masuk %s, keluar %s%s", r["flow"], r["status"], r.get("rows_in"), r.get("rows_out"),
                 f" ({r['error']})" if r.get("error") else "")
    print(json.dumps(results, indent=1, ensure_ascii=False, default=str))
    return 0 if all(r["status"] == "ok" for r in results) else 1


def mark_stale_runs(con) -> int:
    """Close pipeline_runs rows left at 'running' by a run that was killed mid-step. Only safe while
    holding RUN_LOCK_KEY: then no other run of these steps can be in progress."""
    return con.execute(
        """update pipeline_runs set status = 'failed', finished_at = now(),
                  error = 'proses berhenti di tengah langkah (dimatikan atau crash)'
           where status = 'running' and flow = any(%s)""",
        (LOCKED_FLOWS,),
    ).rowcount


class LockLost(Exception):
    """The connection holding RUN_LOCK_KEY dropped and another run took the lock meanwhile."""


def _revive(con):
    """Return `con` if it still answers, else a fresh connection holding the run lock again. The lock went
    with the dropped session, so a `search` may hold it now: wait for it like `search` waits, else LockLost."""
    try:
        con.execute("select 1")
        return con
    except psycopg.OperationalError:
        log.warning("koneksi database terputus selama langkah panjang; menyambung ulang")
        con.close()
        fresh = db.connect()
        if not take_lock(fresh, SEARCH_LOCK_WAIT_S):
            fresh.close()
            raise LockLost
        return fresh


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
        if not take_lock(con):
            log.warning("run lain masih berjalan; run ini dilewati")
            return 0
        if writer is not None and (stale := mark_stale_runs(con)):
            log.warning("%s baris pipeline_runs yang macet di 'running' ditandai gagal", stale)
        if "ingest" in steps:
            keys = hot_issue_keys(con)
            results.append(db.track(writer, "ingest", meta, lambda: ingest.run(writer, since, keys)))
        if "discover" in steps:
            con = _revive(con)  # the ingest can outlast Neon's idle timeout
            writer = None if args.dry_run else con
            if args.dry_run or discover.recently_ran(con, DISCOVER_EVERY):
                results.append({"flow": "discover", "status": "ok", "skipped": "dry run" if args.dry_run else
                                f"sudah jalan dalam {DISCOVER_EVERY}"})
            else:
                results.append(db.track(writer, "discover", meta, lambda: discover.run(con)))
        if "label" in steps:
            con = _revive(con)
            writer = None if args.dry_run else con
            results.append(db.track(writer, "label", meta, lambda: label.run(con, dry_run=args.dry_run, limit=args.limit)))
        if "score" in steps:
            con = _revive(con)
            writer = None if args.dry_run else con
            results.append(db.track(writer, "score", meta, lambda: score.run(con, dry_run=args.dry_run)))
    except LockLost:
        log.warning("run lain memegang kunci setelah koneksi terputus; langkah sisanya dilewati")
    finally:
        con.close()
    return report(results)


def label_and_score(con, meta: dict, new: int, as_of: datetime | None = None) -> list[dict]:
    """Label + rescore only when `new` articles arrived; the freeze (as_of set) always scores."""
    results = []
    if new:
        results.append(db.track(con, "label", meta, lambda: label.run(con, limit=realtime.LABEL_LIMIT)))
    if new or as_of:
        results.append(db.track(con, "freeze" if as_of else "score", meta, lambda: score.run(con, as_of=as_of)))
    return results


def rss_then_score(lock_wait_s: float, as_of: datetime | None = None) -> int:
    """RSS (conditional GET) -> label + score the rolling edition, or with as_of the frozen one."""
    meta = {"job": "freeze" if as_of else "realtime"}
    con = db.connect()
    try:
        if not take_lock(con, lock_wait_s):
            log.warning("run lain masih berjalan; run ini dilewati")
            return 1 if as_of else 0  # a missed freeze must show up as a failed flow run
        if stale := mark_stale_runs(con):
            log.warning("%s baris pipeline_runs yang macet di 'running' ditandai gagal", stale)
        results = [db.track(con, "ingest", meta, lambda: realtime.ingest_rss(con))]
        results += label_and_score(con, meta, results[0].get("rows_out") or 0, as_of)
    finally:
        con.close()
    return report(results)


def cmd_realtime(_args: argparse.Namespace) -> int:
    return rss_then_score(0)


def cmd_freeze(_args: argparse.Namespace) -> int:
    """Close edition D at D 07:00 WIB (window D-1 07:00 -> D 07:00) after one last RSS pull."""
    return rss_then_score(FREEZE_LOCK_WAIT_S, as_of=score.freeze_as_of(now_utc()))


def cmd_search(_args: argparse.Namespace) -> int:
    con = db.connect()
    try:
        keys = hot_issue_keys(con)
        started = time.monotonic()
        try:  # network only, without the lock, so realtime runs go on meanwhile
            pulled = realtime.pull_search(keys)
        except Exception as exc:  # noqa: BLE001 - recorded as the failed `search` row below
            pulled = exc
        con = db.alive(con)  # idle through the pull, which can outlast Neon's idle timeout
        if not take_lock(con, SEARCH_LOCK_WAIT_S):
            log.warning("run lain masih berjalan; hasil pencarian ini dilewati (run berikutnya mencakup jendelanya)")
            return 0
        if stale := mark_stale_runs(con):
            log.warning("%s baris pipeline_runs yang macet di 'running' ditandai gagal", stale)
        meta = {"job": "search", "pull_s": round(time.monotonic() - started, 1)}
        results = [db.track(con, "search", meta, lambda: realtime.write_search(con, pulled))]
        results += label_and_score(con, meta, results[0].get("rows_out") or 0)
    finally:
        con.close()
    return report(results)


def cmd_backfill(args: argparse.Namespace) -> int:
    if not 1 <= args.days <= MAX_BACKFILL_DAYS:
        raise SystemExit(f"--days harus 1..{MAX_BACKFILL_DAYS}")
    con = db.connect()
    writer = None if args.dry_run else con
    today = datetime.now(WIB).date()
    meta = {"days": args.days, "today": today.isoformat(), "dry_run": args.dry_run}
    results = []
    try:
        if not take_lock(con):
            log.error("run lain masih berjalan; coba lagi setelah selesai")
            return 1
        if writer is not None and (stale := mark_stale_runs(con)):
            log.warning("%s baris pipeline_runs yang macet di 'running' ditandai gagal", stale)
        keys = [r["key"] for r in label.active_issues(con) if r["key"] in ISSUES]
        results.append(db.track(writer, "backfill", {**meta, "step": "ingest"},
                                lambda: backfill.ingest(con, writer, keys, today, args.days)))
        con = _revive(con)  # the ingest can outlast Neon's idle timeout
        writer = None if args.dry_run else con
        results.append(db.track(writer, "backfill", {**meta, "step": "label"},
                                lambda: label.run(con, dry_run=args.dry_run, limit=args.limit)))
        con = _revive(con)
        writer = None if args.dry_run else con
        results.append(db.track(writer, "backfill", {**meta, "step": "score"},
                                lambda: backfill.score_days(con, today, args.days, args.dry_run)))
    except LockLost:
        log.warning("run lain memegang kunci setelah koneksi terputus; langkah sisanya dilewati")
    finally:
        con.close()
    print(json.dumps(results, indent=1, ensure_ascii=False, default=str))
    return 0 if all(r["status"] == "ok" for r in results) else 1


def cmd_discover(args: argparse.Namespace) -> int:
    """Discover new issues from the last 48 h of news, tag the window's untagged articles, retire stale auto issues.
    --dry-run only reads (it still asks Claude) and prints what it would create; --as-of replays a past moment."""
    as_of = datetime.fromisoformat(args.as_of) if args.as_of else None
    if as_of is not None and as_of.tzinfo is None:
        as_of = as_of.replace(tzinfo=WIB)
    con = db.connect()
    try:
        if args.dry_run:
            result = db.track(None, "discover", {}, lambda: discover.run(con, as_of, True, not args.no_claude))
        else:
            if not take_lock(con, SEARCH_LOCK_WAIT_S):
                log.error("run lain masih berjalan; coba lagi setelah selesai")
                return 1
            if stale := mark_stale_runs(con):
                log.warning("%s baris pipeline_runs yang macet di 'running' ditandai gagal", stale)
            result = db.track(con, "discover", {"as_of": args.as_of},
                              lambda: discover.run(con, as_of, False, not args.no_claude))
    finally:
        con.close()
    print(json.dumps(result, indent=1, ensure_ascii=False, default=str))
    return 0 if result["status"] == "ok" else 1


def cmd_rescore(args: argparse.Namespace) -> int:
    """Re-tag issues with the current matcher, then re-score every pipeline edition without notifications.
    Run after changing issue keywords or the `viral_calibration` setting."""
    con = db.connect()
    writer = None if args.dry_run else con
    try:
        if not take_lock(con):
            log.error("run lain masih berjalan; coba lagi setelah selesai")
            return 1
        if writer is not None and (stale := mark_stale_runs(con)):
            log.warning("%s baris pipeline_runs yang macet di 'running' ditandai gagal", stale)
        meta = {"dry_run": args.dry_run}
        results = [db.track(writer, "rescore", {**meta, "step": "retag"}, lambda: label.retag(con, args.dry_run))]
        if args.dry_run:  # the scores would still read the old tags
            results.append({"flow": "rescore", "status": "ok", "step": "score", "skipped": "dry run"})
        else:
            results.append(db.track(writer, "rescore", {**meta, "step": "score"}, lambda: score.rescore_all(con)))
    finally:
        con.close()
    print(json.dumps(results, indent=1, ensure_ascii=False, default=str))
    return 0 if all(r["status"] == "ok" for r in results) else 1


def read_oneshot(path: str) -> list[tuple[int, int, bool]]:
    """TSV lines `article_id<TAB>level 1-5<TAB>about_government 0|1`."""
    out = []
    with open(path, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            if not line.strip():
                continue
            parts = line.rstrip("\n").split("\t")
            if len(parts) != 3 or parts[2] not in ("0", "1"):
                raise ValueError(f"baris {n}: format harus id<TAB>level<TAB>0|1")
            out.append((int(parts[0]), int(parts[1]), parts[2] == "1"))
    return out


def cmd_label_oneshot(args: argparse.Namespace) -> int:
    """Write interim one-shot labels (Claude Code, until Jev). Run `rescore` afterwards."""
    labels = read_oneshot(args.file)
    con = db.connect()
    writer = None if args.dry_run else con
    try:
        if not take_lock(con):
            log.error("run lain masih berjalan; coba lagi setelah selesai")
            return 1
        result = db.track(writer, "label-oneshot", {"dry_run": args.dry_run},
                          lambda: label.apply_oneshot(con, labels, args.dry_run))
    finally:
        con.close()
    print(json.dumps(result, indent=1, ensure_ascii=False, default=str))
    return 0 if result["status"] == "ok" else 1


def cmd_apify(args: argparse.Namespace) -> int:
    """One capped, paid Apify pull. Locked unless BAKOM_APIFY_ENABLED=1 and APIFY_TOKEN are set, also for
    --dry-run, which only reads the active issues from the DB and calls nothing at Apify."""
    token = apify.unlock()
    apify.check_max_items(args.max_items)
    since = parse_since(args.since)
    con = db.connect()
    try:
        keys = [r["key"] for r in label.active_issues(con)]
        plan = apify.plan(args.platform, keys, args.max_items, since, now_utc())
        if args.dry_run:
            print(json.dumps({"dry_run": True, **plan, "citizen_hmac_key_ok": apify.hmac_key_ok()},
                             indent=1, ensure_ascii=False))
            return 0
        meta = {k: plan[k] for k in ("platform", "actor", "max_items", "window", "estimated_usd")}
        result = db.track(con, "apify", meta,
                          lambda: apify.run(con, args.platform, keys, args.max_items, since, token))
    finally:
        con.close()
    print(json.dumps(result, indent=1, ensure_ascii=False, default=str))
    return 0 if result["status"] == "ok" else 1


def cmd_comments(args: argparse.Namespace) -> int:
    """PRS comments on the top posts per issue (comments.py). Off unless settings prs_comments.enabled: then it logs
    so and exits 0 without any HTTP. --dry-run prints the plan (posts, comments per platform, estimated USD) from the
    DB only, enabled or not, and needs no Apify token; a real run also needs the Apify lock (apify.unlock)."""
    as_of = datetime.fromisoformat(args.as_of) if args.as_of else now_utc()
    if as_of.tzinfo is None:
        as_of = as_of.replace(tzinfo=WIB)
    con = db.connect()
    try:
        cfg = comments.load_settings(con)
        if not args.dry_run and not cfg["enabled"]:
            log.info("PRS komentar nonaktif (settings prs_comments.enabled = false): tidak ada tarikan")
            return 0
        if not args.dry_run:
            token = apify.unlock()
        plan = comments.plan(con, as_of, cfg)
        if args.dry_run:
            print(json.dumps({"dry_run": True, **comments.summary(plan), "citizen_hmac_key_ok": apify.hmac_key_ok()},
                             indent=1, ensure_ascii=False, default=str))
            return 0
        results = comments.run(con, plan, token)
    finally:
        con.close()
    print(json.dumps(results, indent=1, ensure_ascii=False, default=str))
    return 0 if all(r["status"] in ("ok", "skipped") for r in results) else 1


def cmd_retention(_args: argparse.Namespace) -> int:
    con = db.connect()
    try:
        result = db.track(con, "retention", {}, lambda: retention.run(con))
    finally:
        con.close()
    print(json.dumps(result, indent=1, ensure_ascii=False, default=str))
    return 0 if result["status"] == "ok" else 1


def cmd_deliver(args: argparse.Namespace) -> int:
    """DM newly published reports to Erlangga on Lark (fixed recipient in reports/deliver.py)."""
    from .reports import deliver

    with db.connect() as con:
        print(json.dumps(deliver.run(con), indent=1, ensure_ascii=False, default=str))
    return 0


def cmd_report(args: argparse.Namespace) -> int:
    """Render one report to <out>/<filename>.pdf (or .html). --fixture renders that JSON as is; otherwise the
    data is built from the DB (reports/build_daily.py, build_media.py, build_daily_lite.py) and --store saves the PDF as a draft."""
    import importlib

    from .reports import render

    if args.store and (args.fixture or args.html_only):
        raise SystemExit("--store hanya untuk laporan yang dibangun dari DB (tanpa --fixture dan --html-only)")
    if args.store and args.kind not in ("daily", "media", "mbg"):  # Laporan v2 lives in report_jobs (the worker)
        raise SystemExit("--store hanya untuk daily, media, mbg; laporan v2 disimpan lewat Generate di /laporan")
    day = args.date or datetime.now(WIB).date().isoformat()
    con = None
    builder = {"daily": "daily", "media": "media", "mbg": "media", "daily_lite": "daily_lite", "media_v2": "media_v2",
               "pejabat": "pejabat", "topik": "topik"}.get(args.kind)
    if args.fixture:
        with open(args.fixture, encoding="utf-8") as f:
            data = json.load(f)
    elif builder is None:
        raise SystemExit(f"--kind {args.kind} belum punya builder dari DB; pakai --fixture")
    else:
        # builder comes from the fixed dict above, never from free user input.
        module = importlib.import_module(f".reports.build_{builder}", __package__)  # nosemgrep: python.lang.security.audit.non-literal-import.non-literal-import
        con = db.connect()
    try:
        if con is not None:
            if args.kind in ("daily_lite", "media_v2", "pejabat", "topik"):  # Laporan v2, then narasi as in the worker
                from .reports import writer

                data = writer.write(module.build(con, day, {"issue": args.issue, "request": args.request or ""}))
            else:  # build_daily/build_media run the writer themselves
                data = getattr(module, f"build_{args.kind}")(con, day)
        html = render.render_html(args.kind, data)
        os.makedirs(args.out, exist_ok=True)
        name = render.filename(args.kind, data.get("date", day), (data.get("params") or {}).get("issue"))
        if args.html_only:
            path = os.path.join(args.out, name.removesuffix(".pdf") + ".html")
            with open(path, "w", encoding="utf-8") as f:
                f.write(html)
        else:
            path = str(render.html_to_pdf(html, os.path.join(args.out, name)))
        out = {"kind": args.kind, "date": data.get("date", day), "path": path}
        if args.store:
            from .reports import store

            with open(path, "rb") as f:
                out["stored_id"] = store.save(con, args.kind, out["date"], name, f.read(), data,
                                              data.get("narrative_source", "template"))
            if args.kind != "daily":  # the /media rows of this edition; a failure is logged, the stored PDF stays
                out["media_sync"] = media_sync_locked(con, [out["date"]], (args.kind,))[0]
    finally:
        if con is not None:
            con.close()
    print(json.dumps(out, indent=1, ensure_ascii=False))
    return 0


def media_sync_locked(con, dates: list[str], kinds: tuple[str, ...]) -> list[dict]:
    """reports/media_sync.sync per date under RUN_LOCK_KEY (held until `con` closes; one transaction per date),
    each a `media-sync` run row."""
    from .reports import media_sync

    if not take_lock(con, SEARCH_LOCK_WAIT_S):
        log.error("run lain masih berjalan; media-sync dilewati")
        return [{"flow": "media-sync", "status": "failed", "error": "kunci run dipegang proses lain"}]
    if stale := mark_stale_runs(con):
        log.warning("%s baris pipeline_runs yang macet di 'running' ditandai gagal", stale)
    return [db.track(con, "media-sync", {"date": d, "kinds": list(kinds)}, lambda d=d: media_sync.sync(con, d, kinds))
            for d in dates]


def cmd_media_sync(args: argparse.Namespace) -> int:
    """Write the /media dashboard rows (clusters, outlet_stats, daily series) of pipeline editions, without a PDF."""
    if (args.date is None) == (args.days is None):
        raise SystemExit("pakai salah satu: --date YYYY-MM-DD atau --days N")
    if args.days is not None and not 1 <= args.days <= MAX_BACKFILL_DAYS:
        raise SystemExit(f"--days harus 1..{MAX_BACKFILL_DAYS}")
    today = datetime.now(WIB).date()
    dates = [args.date] if args.date else [(today - timedelta(days=k)).isoformat() for k in range(args.days - 1, -1, -1)]
    kinds = (args.kind,) if args.kind else ("media", "mbg")
    with db.connect() as con:
        results = media_sync_locked(con, dates, kinds)
    print(json.dumps(results, indent=1, ensure_ascii=False, default=str))
    return 0 if all(r["status"] == "ok" for r in results) else 1

def cmd_worker(args: argparse.Namespace) -> int:
    """Work the on-demand report queue of /laporan (report_jobs); --once stops when it is empty."""
    from .reports import worker

    try:
        n = worker.loop(db.connect(), once=args.once)  # loop closes the connection it ends with
    except psycopg.errors.UndefinedTable as exc:  # exit; launchd restarts it after ThrottleInterval, no hot loop
        log.error("tabel antrean laporan belum ada (jalankan migrasi 023_report_jobs di database ini): %s", exc)
        return 1
    print(json.dumps({"jobs": n}))
    return 0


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
    rs = sub.add_parser("rescore", help="tag ulang isu (pencocok kata kunci) lalu skor ulang semua edisi pipeline, tanpa notifikasi")
    rs.add_argument("--dry-run", action="store_true", help="hitung perubahan tag saja, tanpa menulis ke DB")
    rs.set_defaults(func=cmd_rescore)
    dc = sub.add_parser("discover", help="temukan isu baru dari berita 48 jam terakhir, tag artikel, pensiunkan isu auto yang sepi")
    dc.add_argument("--dry-run", action="store_true", help="cetak usulan isu tanpa menulis ke DB (tetap memanggil Claude)")
    dc.add_argument("--as-of", help="akhir jendela, ISO 8601, mis. 2026-10-26T07:00+07:00 (default sekarang)")
    dc.add_argument("--no-claude", action="store_true", help="hanya kelompok kandidat, tanpa memanggil Claude")
    dc.set_defaults(func=cmd_discover)
    lo = sub.add_parser("label-oneshot", help="tulis label sementara satu kali (Claude Code) dari TSV; lalu jalankan rescore")
    lo.add_argument("file", help="TSV: id_artikel, level 1-5, tentang pemerintah 0|1")
    lo.add_argument("--dry-run", action="store_true", help="hitung baris yang akan ditulis, tanpa menulis")
    lo.set_defaults(func=cmd_label_oneshot)
    s = sub.add_parser("status", help="ringkasan run, sumber, artikel")
    s.set_defaults(func=cmd_status)
    sub.add_parser("retention", help="hapus sesi kedaluwarsa, percobaan login > 90 hari, berkas mentah lama").set_defaults(
        func=cmd_retention)
    sub.add_parser("realtime", help="RSS (GET bersyarat) -> label + skor edisi berjalan bila ada artikel baru").set_defaults(
        func=cmd_realtime)
    sub.add_parser("search", help="Google News + GDELT 1 jam terakhir -> label + skor bila ada artikel baru").set_defaults(
        func=cmd_search)
    sub.add_parser("freeze", help="tutup edisi hari ini (07.00 -> 07.00 WIB) setelah tarikan RSS terakhir").set_defaults(
        func=cmd_freeze)
    af = sub.add_parser("apify", help="TERKUNCI, berbayar: satu tarikan Apify TikTok/Instagram/X/Facebook/YouTube/Threads (lihat README)")
    af.add_argument("--platform", required=True, choices=sorted(apify.ACTORS))
    af.add_argument("--max-items", type=int, required=True, help=f"batas item, 1..{apify.MAX_ITEMS}")
    af.add_argument("--since", default="24h", help="jendela unggahan, mis. 24h, 7d (default 24h)")
    af.add_argument("--dry-run", action="store_true", help="cetak aktor, input, jendela dan estimasi biaya; tanpa memanggil Apify")
    af.set_defaults(func=cmd_apify)
    cm = sub.add_parser("comments", help="BERBAYAR, nonaktif bawaan: komentar unggahan teratas per isu untuk PRS (lihat comments.py)")
    cm.add_argument("--dry-run", action="store_true", help="cetak rencana (unggahan, komentar per platform, estimasi USD); tanpa HTTP")
    cm.add_argument("--as-of", help="akhir jendela 48 jam, ISO 8601, mis. 2026-10-26T07:00+07:00 (default sekarang)")
    cm.set_defaults(func=cmd_comments)
    rp = sub.add_parser("report", help="render laporan PDF (Daily Brief, Media Summary, Media Summary MBG/BGN, Daily Brief Lite)")
    rp.add_argument("--kind", required=True, choices=["daily", "media", "mbg", "daily_lite", "media_v2", "pejabat", "topik"])
    rp.add_argument("--date", help="tanggal edisi YYYY-MM-DD (default hari ini WIB)")
    rp.add_argument("--fixture", help="render JSON ini apa adanya, tanpa DB")
    rp.add_argument("--issue", help="kunci isu aktif (--kind pejabat), mis. karhutla")
    rp.add_argument("--out", default=".", help="folder keluaran (default folder kerja)")
    rp.add_argument("--store", action="store_true", help="simpan PDF sebagai draft di generated_reports (tanpa --fixture)")
    rp.add_argument("--request", help="topik Analisis Topik (teks bebas, maks 200 karakter; --kind topik)")
    rp.add_argument("--html-only", action="store_true", help="tulis HTML saja, tanpa Chrome")
    rp.set_defaults(func=cmd_report)
    ms = sub.add_parser("media-sync", help="tulis baris dasbor /media (klaster, media, seri harian) edisi pipeline, tanpa PDF")
    ms.add_argument("--date", type=lambda v: date.fromisoformat(v).isoformat(), help="satu edisi YYYY-MM-DD")
    ms.add_argument("--days", type=int, help=f"N edisi terakhir s.d. hari ini WIB (1..{MAX_BACKFILL_DAYS})")
    ms.add_argument("--kind", choices=["media", "mbg"], help="satu cakupan saja (default keduanya)")
    ms.set_defaults(func=cmd_media_sync)

    wk = sub.add_parser("worker", help="kerjakan antrean laporan Generate di /laporan (report_jobs), berulang")
    wk.add_argument("--once", action="store_true", help="berhenti saat antrean kosong")
    wk.set_defaults(func=cmd_worker)
    sub.add_parser("deliver", help="kirim laporan terbit yang belum terkirim ke DM Lark Erlangga").set_defaults(
        func=cmd_deliver)
    sub.add_parser("serve", help="Prefect 3 runner: realtime, pencarian, freeze 07.00, retensi 02.30 (WIB)").set_defaults(
        func=cmd_serve)
    args = ap.parse_args(argv)
    return args.func(args)

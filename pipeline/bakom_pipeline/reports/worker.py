"""Report worker (Laporan v2): claims on-demand jobs that /laporan queued in report_jobs (migration 023), builds the
report in four stages and writes progress and the result back to the same row, so the page can show a progress bar
and then the preview. Claims use FOR UPDATE SKIP LOCKED, so several workers may run; a job left 'running' by a worker
that died fails after STALE_MIN minutes. When the queue is empty the worker waits on LISTEN report_jobs: a queued job
(NOTIFY from the trigger in migration 027) wakes it at once, and it also checks every POLL_S seconds in case a notify
was missed. The database runs on the same iMac, so the open connection costs nothing.

Data: a kind with a builder in BUILDERS is built from the DB. In development only (BAKOM_REPORTS_SAMPLE=1), a kind
without one renders its fixture (the reference report), marked sample=true and labelled "Data contoh" in the preview;
anywhere else such a job fails as not yet available, because product pages never show sample data (DESIGN.md).
"""
import json
import logging
import re
import tempfile
import time
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb

from .. import db
from ..config import env
from . import build_daily_lite, build_media_v2, build_pejabat, build_topik, render, writer

log = logging.getLogger(__name__)
STALE_MIN = 20
POLL_S = 30.0
# stage -> (start %, end %): the bar moves inside a stage as its work reports progress
STAGES = {"data": (0, 20), "narasi": (20, 70), "html": (70, 85), "pdf": (85, 100)}
FIXTURES = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "reports"
FIXTURE = {"daily_lite": "daily_lite_26okt.json", "media_v2": "media_v2_26okt.json", "pejabat": "pejabat_karhutla_26okt.json",
           "topik": "topik_msci_24okt.json"}
BUILDERS: dict = {"daily_lite": build_daily_lite.build, "media_v2": build_media_v2.build, "pejabat": build_pejabat.build,
                  "topik": build_topik.build}  # kind -> fn(con, day: str, params: dict) -> report data


def claim(con: psycopg.Connection) -> dict | None:
    """The oldest queued job, now 'running' and owned by this worker; None when the queue is empty."""
    return con.execute(
        """update report_jobs set status = 'running', stage = 'data', progress = 0, started_at = now()
           where id = (select id from report_jobs where status = 'queued' order by created_at
                       for update skip locked limit 1)
           returning id, kind, edition_date::text as day, params""").fetchone()


def reap(con: psycopg.Connection) -> int:
    return con.execute(
        """update report_jobs set status = 'failed', finished_at = now(),
             error = 'Worker berhenti saat menyusun laporan; coba lagi.'
           where status = 'running' and started_at < now() - make_interval(mins => %s)""", (STALE_MIN,)).rowcount


def progress(con: psycopg.Connection, job_id: int, stage: str, share: float = 0.0) -> None:
    """share 0..1 = how far through `stage`."""
    lo, hi = STAGES[stage]
    con.execute("update report_jobs set stage = %s, progress = %s where id = %s and status = 'running'",
                (stage, round(lo + (hi - lo) * max(0.0, min(share, 1.0))), job_id))


def build(con: psycopg.Connection, job: dict) -> tuple[dict, bool]:
    """(report data, sample?)."""
    if job["kind"] in BUILDERS:
        return BUILDERS[job["kind"]](con, job["day"], job["params"] or {}), False
    if job["kind"] not in FIXTURE or env("BAKOM_REPORTS_SAMPLE") != "1":
        raise ValueError(f"laporan {job['kind']} belum tersedia dari data edisi (builder belum ada)")
    return json.loads((FIXTURES / FIXTURE[job["kind"]]).read_text(encoding="utf-8")), True


def summary(data: dict) -> str:
    """The WhatsApp text that goes with the PDF: the report's own when it has one, else title, date and cover lede."""
    if data.get("summary"):
        return data["summary"]
    cover = data.get("cover") or data["pages"][0]  # Analisis Topik: the cover is page 1
    title = f"{data['title']}: {data['short_title']}" if data.get("short_title") else data["title"]
    return f"{title} – {data['date_label']}\nData per {data['data_as_of']}\n\n{rich_plain(cover['lede'])}"


def rich_plain(s: str) -> str:
    """Topik markup (**bold**, *italic*, ^1,2^) dropped for the plain WhatsApp text."""
    return re.sub(r"\s*\^[\d,\s]+\^", "", re.sub(r"\*\*?(.+?)\*\*?", r"\1", s))


def run(con: psycopg.Connection, job: dict) -> psycopg.Connection:
    """Build one claimed job to the end; a failure is written to the row, never raised. Returns the connection to
    keep using: the narasi stage waits minutes on Claude Code, and Neon may drop the idle one meanwhile."""
    jid = job["id"]
    try:
        data, sample = build(con, job)
        progress(con, jid, "narasi")
        data = writer.write(data, on_progress=lambda done, total: progress(con, jid, "narasi", done / total))
        con = db.alive(con)
        progress(con, jid, "html")
        html = render.render_html(job["kind"], data)
        progress(con, jid, "pdf")
        # the report's own issue name (data.params.issue, e.g. "karhutla") names the file; the job's issue key is the fallback
        name = render.filename(job["kind"], data.get("date", job["day"]), (data.get("params") or job["params"] or {}).get("issue"))
        with tempfile.TemporaryDirectory() as tmp:
            pdf = render.html_to_pdf(html, Path(tmp) / name).read_bytes()
        con.execute(
            """update report_jobs set status = 'done', stage = null, progress = 100, finished_at = now(), filename = %s,
                 pdf = %s, html = %s, data = %s, summary = %s, narrative_source = %s, sample = %s
               where id = %s and status = 'running'""",
            (name, pdf, html, Jsonb(data), summary(data), data.get("narrative_source", "template"), sample, jid))
        log.info("laporan %s #%s selesai (%d KB%s)", job["kind"], jid, len(pdf) // 1024, ", data contoh" if sample else "")
    except Exception as exc:  # any failure: the row is the error report the page shows
        log.exception("laporan #%s gagal", jid)
        con = db.alive(con)
        con.execute("update report_jobs set status = 'failed', finished_at = now(), error = %s where id = %s",
                    (f"{type(exc).__name__}: {exc}"[:500], jid))
    return con


def wait(con: psycopg.Connection, poll_s: float) -> None:
    """Sleep until a job is queued (NOTIFY report_jobs, migration 027) or poll_s passes, whichever comes first."""
    try:
        con.execute("LISTEN report_jobs")
        for _ in con.notifies(timeout=poll_s, stop_after=1):
            pass
    except psycopg.Error:
        time.sleep(poll_s)  # a dropped connection: db.alive reconnects at the next poll


def loop(con: psycopg.Connection, once: bool = False, poll_s: float = POLL_S) -> int:
    """Work the queue; once=True stops when it is empty. Returns the number of jobs run. A dropped connection is
    replaced (db.alive) before each poll; the last one is closed on return."""
    done = 0
    try:
        while True:
            con = db.alive(con)
            reap(con)
            job = claim(con)
            if job:
                con = run(con, job)
                done += 1
            elif once:
                return done
            else:
                wait(con, poll_s)
    finally:
        con.close()

"""Postgres connection plus the pipeline_runs / source_status bookkeeping."""
import json
import time
from collections.abc import Callable
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .config import database_url

CONNECT_ATTEMPTS = 3
CONNECT_RETRY_S = 10


def connect(url: str | None = None) -> psycopg.Connection:
    """Autocommit connection: data writes open their own `with con.transaction()`, so a
    failed step rolls back its data but its pipeline_runs row still lands."""
    # TCP keepalives: a long ingest sits idle while it waits on slow feeds (GDELT 429 back-off) and Neon
    # or a NAT drops idle connections ("the connection is closed").
    for attempt in range(CONNECT_ATTEMPTS):
        try:
            return psycopg.connect(
                url or database_url(), autocommit=True, row_factory=dict_row,
                keepalives=1, keepalives_idle=30, keepalives_interval=10, keepalives_count=5,
            )
        except psycopg.OperationalError:  # e.g. a transient "failed to resolve host" on the runner
            if attempt == CONNECT_ATTEMPTS - 1:
                raise
            time.sleep(CONNECT_RETRY_S)


def alive(con: psycopg.Connection) -> psycopg.Connection:
    """`con` if it still answers, else a new connection. Call it before writing after a long network pull:
    Neon drops a connection left idle that long ("the connection is closed"). A dropped `con` is closed
    here, so the caller's db.track records the step on a connection of its own."""
    try:
        con.execute("select 1")
        return con
    except psycopg.OperationalError:
        con.close()
        return connect()


def track(con: psycopg.Connection | None, flow: str, meta: dict, body: Callable[[], dict]) -> dict:
    """Run one flow step and record it in pipeline_runs. `body` returns
    {"rows_in", "rows_out", ...extra meta}. con=None (dry run) records nothing.
    Never raises: a failed step is returned as {"status": "failed", "error": ...}."""
    run_id = None
    if con is not None:
        run_id = con.execute(
            "insert into pipeline_runs (flow, status, meta) values (%s, 'running', %s) returning id",
            (flow, Jsonb(meta)),
        ).fetchone()["id"]
    try:
        out = body()
        status, error = "ok", None
    except Exception as exc:  # noqa: BLE001 - the run row is the error report
        out, status, error = {}, "failed", f"{type(exc).__name__}: {exc}"[:2000]
    result = {"flow": flow, "status": status, "error": error, **out}
    if con is not None:
        try:
            _finish(con, status, out, error, run_id)
        except psycopg.OperationalError:  # dropped while the body ran: bookkeeping must still land
            with connect() as fresh:
                _finish(fresh, status, out, error, run_id)
        result["run_id"] = run_id
    return result


def _finish(con: psycopg.Connection, status: str, out: dict, error: str | None, run_id: int) -> None:
    extra = {k: v for k, v in out.items() if k not in ("rows_in", "rows_out")}
    con.execute(
        """update pipeline_runs set finished_at = now(), status = %s, rows_in = %s,
             rows_out = %s, error = %s, meta = meta || %s where id = %s""",
        (status, out.get("rows_in"), out.get("rows_out"), error, Jsonb(_jsonable(extra)), run_id),
    )


def source_ok(con: psycopg.Connection, source: str, items_24h: int | None) -> None:
    """items_24h=None (a feed that answered 304) keeps the count from the feed's last full answer."""
    con.execute(
        """insert into source_status (source, last_ok_at, items_24h, updated_at)
           values (%s, now(), coalesce(%s, 0), now())
           on conflict (source) do update set last_ok_at = now(),
             items_24h = coalesce(%s, source_status.items_24h), updated_at = now()""",
        (source, items_24h, items_24h),
    )


def source_error(con: psycopg.Connection, source: str, error: str) -> None:
    con.execute(
        """insert into source_status (source, last_error_at, last_error, updated_at)
           values (%s, now(), %s, now())
           on conflict (source) do update set last_error_at = now(), last_error = excluded.last_error,
             updated_at = now()""",
        (source, error[:500]),
    )


def _jsonable(value: Any) -> Any:
    return json.loads(json.dumps(value, default=str))

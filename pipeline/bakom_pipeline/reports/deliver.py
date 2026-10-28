"""Send newly published report PDFs as a Lark direct message to one fixed person (RECIPIENT, hardcoded on
purpose: there is no setting that could send them anywhere else). Per edition date: one short text line, then
each PDF. A sent report gets generated_reports.delivered_at, so it is never sent twice; the Lark idempotency key
also guards a send whose delivered_at write was lost. Sent as the Bakom bot (a user cannot DM themselves)."""
import subprocess
import tempfile
from collections.abc import Callable
from pathlib import Path

import psycopg

# Erlangga Nursyahbani. The only recipient. His open_id in the Lark app of lark-cli profile PROFILE (open_ids are per app).
RECIPIENT = "ou_989d73560ede804cbf02b174937aa627"
# lark-cli profile of that app, set up beside the iMac's other lark-cli logins by deploy/imac/lark-profile.sh.
PROFILE = "bakom"
# Reports published longer ago than this stay on the dashboard only (no backlog flood on first run).
RECENT_DAYS = 2
SEND_TIMEOUT_S = 120
LABEL = {"daily": "Daily Brief", "media": "Media Summary", "mbg": "Media Summary MBG/BGN"}


def lark_send(args: list[str], key: str, cwd: Path | None = None) -> None:
    """One message to RECIPIENT; args = ["--text", "..."] or ["--file", "<name in cwd>"] (lark-cli rejects
    absolute paths)."""
    done = subprocess.run(
        ["lark-cli", "im", "+messages-send", "--as", "bot", "--user-id", RECIPIENT, *args, "--idempotency-key", key, "--profile", PROFILE],
        cwd=cwd, capture_output=True, text=True, timeout=SEND_TIMEOUT_S, check=False,
    )
    if done.returncode != 0:
        raise RuntimeError(f"lark-cli gagal mengirim {args[-1][:80]}: {(done.stderr or done.stdout).strip()[:500]}")


def run(con: psycopg.Connection, send: Callable[..., None] = lark_send) -> dict:
    rows = con.execute(
        """select id, kind, edition_date, filename, pdf, sha256 from generated_reports
           where status = 'published' and delivered_at is null
             and published_at > now() - make_interval(days => %s)
           order by edition_date, kind""",
        (RECENT_DAYS,),
    ).fetchall()
    sent = []
    with tempfile.TemporaryDirectory() as tmp:
        for date in sorted({r["edition_date"] for r in rows}):
            day = [r for r in rows if r["edition_date"] == date]
            names = ", ".join(LABEL[r["kind"]] for r in day)
            send(["--text", f"Laporan harian Bakom {date:%d-%m-%Y}: {names} (PDF terlampir)."],
                 f"bakom-day-{date:%Y%m%d}-" + "-".join(str(r["id"]) for r in day)[:30])
            for r in day:
                path = Path(tmp) / r["filename"]
                path.write_bytes(r["pdf"])
                send(["--file", path.name], f"bakom-report-{r['id']}-{r['sha256'][:16]}", cwd=path.parent)
                con.execute("update generated_reports set delivered_at = now() where id = %s", (r["id"],))
                sent.append(r["filename"])
    return {"rows_in": len(rows), "rows_out": len(sent), "sent": sent}

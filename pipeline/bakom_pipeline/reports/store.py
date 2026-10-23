"""Store a built report PDF in generated_reports (migration 021): a draft for review on /laporan, or published at
once when BAKOM_REPORTS_AUTO_PUBLISH=1 (the iMac runner). A rebuild replaces a draft or rejected row of the same
kind and date; a published row is never overwritten (Tarik it on /laporan first)."""
import hashlib
import os

import psycopg
from psycopg.types.json import Jsonb

KEEP_DAYS = 30
KEEP_PUBLISHED_DAYS = 90


def save(con: psycopg.Connection, kind: str, date: str, filename: str, pdf_bytes: bytes, data: dict,
         narrative_source: str) -> int | None:
    """Insert or replace the report; returns its id, or None when that report is already published (kept).
    Prunes old rows in the same transaction."""
    publish = os.environ.get("BAKOM_REPORTS_AUTO_PUBLISH", "").strip() == "1"
    with con.transaction():
        row = con.execute(
            """insert into generated_reports (kind, edition_date, filename, pdf, sha256, size_bytes, data, narrative_source,
                 status, published_at)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s, case when %s then now() end)
               on conflict (kind, edition_date) do update set
                 status = excluded.status, published_at = excluded.published_at, published_by = null,
                 filename = excluded.filename, pdf = excluded.pdf, sha256 = excluded.sha256,
                 size_bytes = excluded.size_bytes, data = excluded.data, narrative_source = excluded.narrative_source,
                 created_at = now(), delivered_at = null
               where generated_reports.status <> 'published'
               returning id""",
            (kind, date, filename, pdf_bytes, hashlib.sha256(pdf_bytes).hexdigest(), len(pdf_bytes), Jsonb(data),
             narrative_source, "published" if publish else "draft", publish),
        ).fetchone()
        prune(con)
    return row["id"] if row else None


def prune(con: psycopg.Connection) -> int:
    """Delete reports whose edition is older than 30 days (published: 90 days), counted in WIB days."""
    return con.execute(
        """delete from generated_reports
           where edition_date < (now() at time zone 'Asia/Jakarta')::date
                 - case when status = 'published' then %s else %s end""",
        (KEEP_PUBLISHED_DAYS, KEEP_DAYS),
    ).rowcount

"""Fallback labeller: Claude Code headless (`claude -p`) reads titles when TypeSafe/Jev cannot answer
(no credits, outage). Writes the same interim `claude-oneshot` labels as `label-oneshot`: titles only,
never over a Jev label, relabelled once Jev answers again."""
import logging
import re
from concurrent.futures import ThreadPoolExecutor

import psycopg

from . import label
from .reports.writer import _claude

log = logging.getLogger(__name__)
BATCH = 50
WORKERS = 3

PROMPT = """Kamu menilai judul berita Indonesia. Untuk setiap baris "id | media | judul", beri:
- level 1-5: sikap berita terhadap pemerintah Indonesia (1 = sangat menentang/mengkritik keras, 2 = cenderung kritis,
  3 = netral/faktual, 4 = cenderung mendukung, 5 = sangat mendukung)
- tentang 1 bila berita tentang pemerintah/kebijakan/pejabat, 0 bila bukan
Nilai hanya dari judul; jangan menebak yang tidak tertulis. Jawab HANYA satu objek JSON: {"<id>": [level, tentang], ...}
untuk semua id.

"""


def _ask(rows: list[dict]) -> list[tuple[int, int, bool]]:
    fold = lambda t: re.sub(r"\s+", " ", t).strip()  # noqa: E731
    lines = "\n".join(f"{r['id']} | {r['outlet'] or '-'} | {fold(r['title'])}" for r in rows)
    out = []
    for art_id, val in _claude(PROMPT + lines).items():
        level, about = int(val[0]), int(val[1])
        if level in range(1, 6) and about in (0, 1):
            out.append((int(art_id), level, bool(about)))
    return out


def run(con: psycopg.Connection, dry_run: bool = False, limit: int = 1500) -> dict:
    rows = label.pending(con, real=False, limit=limit)
    if dry_run or not rows:
        return {"rows_in": len(rows), "rows_out": 0, "model": label.CLAUDE_MODEL, "dry_run": dry_run}
    batches = [rows[i:i + BATCH] for i in range(0, len(rows), BATCH)]

    def one(batch):
        try:
            return _ask(batch), None
        except Exception as exc:  # noqa: BLE001 - one bad batch must not drop the rest
            return [], f"{type(exc).__name__}: {exc}"[:200]

    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        results = list(pool.map(one, batches))
    labels = [x for got, _ in results for x in got]
    errors = [e for _, e in results if e][:5]
    if errors:
        log.warning("label-claude: %d batch gagal: %s", len(errors), errors[0])
    if not labels:
        raise RuntimeError(f"label-claude: tidak ada label dari {len(batches)} batch: {'; '.join(errors)}")
    done = label.apply_oneshot(con, labels)
    return {"rows_in": len(rows), "rows_out": done["rows_out"], "model": label.CLAUDE_MODEL,
            "failed_batches": len(errors), "errors": errors}

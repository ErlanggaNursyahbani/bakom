# Laporan v2: handover (Kemal → Erlangga)

Branch `feat/laporan-v2`, one PR. Kemal built the report side (layouts, charts, wording, job queue, UI). Erlangga continues in the **same branch and PR**: the data builders, PRS from comments, and the worker on the iMac. How to change inputs, pages or report types: [`laporan-v2.md`](laporan-v2.md).

## What is done

| Report | Format | Fixture (the JSON contract) | Card |
|---|---|---|---|
| Daily Brief Lite | 18 pp, A4 landscape | `pipeline/tests/fixtures/reports/daily_lite_26okt.json` | live |
| Media Summary | 31 pp, A4 portrait | `media_v2_26okt.json` | live |
| Peta Pernyataan Pejabat | 24 slides, 16:9 (issue picker) | `pejabat_karhutla_26okt.json` | live |
| Analisis Topik | 9–13 pp, A4 portrait, block-based (free-text topic) | `topik_msci_24okt.json` | live |

- Each fixture transcribes a client reference report (26 Okt 2026 PDFs; Analisis Topik: the 24 Okt MSCI sample). Generators for them are in `pipeline/tests/fixtures/reports/gen/`. Values that the references showed only as chart images are estimates.
- `/laporan` → Generate laporan: job queue (`report_jobs`, migration 023), worker stages data → narasi → html → pdf with a real progress bar, sandboxed preview, Unduh PDF, Salin ringkasan WA, Terbitkan (private to the requester until a different reviewer approves).
- Wording: `claude -p` rewrites the narrative fields (about 1–3 min per report). A number guard drops any sentence with a number that is not in the data.
- Tests: `pipeline` 233 pass; web report unit tests pass. Three integration tests in `quick-reports.int.test.ts` fail on `main` too (seed data), unrelated.

## Run it locally

```bash
# web (Node 24), port 3001 if 3000 is taken
cd web && npm run dev
# worker: picks up queued jobs
cd pipeline && .venv/bin/python -m bakom_pipeline worker
# render one report from a fixture, no DB
.venv/bin/python -m bakom_pipeline report --kind topik --fixture tests/fixtures/reports/topik_msci_24okt.json --out /tmp/x
```

`web/.env.local` (dev only): `BAKOM_REPORTS_SAMPLE=1` lets the worker render the fixtures while no builder exists; the preview then shows a "Data contoh" chip. **Never set it in production.**

## Your part

1. **Open question first (ask Batak):** should the builders use the latest *closed* edition (07:00 WIB freeze, as the dashboard does) or the live window for intraday reports?
2. **Builders** in `BUILDERS` (`pipeline/bakom_pipeline/reports/worker.py`): DB → the same JSON shape as each fixture. Change a field only together with its template and fixture.
   - `daily_lite`: `build_daily_lite(con, day)`.
   - `media_v2`: also needs the 3-month Peta Tokoh data (13 weekly MAS points per jabatan, monthly cluster shares, PTS).
   - `pejabat` (`params.issue`): statements register per issue (no., speaker, direction, VM K/L, impact, guidance), per-official PRS/MAS/PTS, comment clusters + top comments, official figures table, MAS per channel. Statement cards take `card.screenshot` (data URI) when available, otherwise a text crop.
   - `topik` (`params.request`, free text ≤ 200 chars, never into SQL or a shell): research pull (news, market data, social), then choose the blocks the topic needs. Every figure needs a source and its `^n^` number; the sources list is the last page.
3. **PRS from comments (Apify):** pull comments on the top posts per issue (cap with `maxTotalChargeUsd`), store them pseudonymised like `social_posts`, stance-label with Jev. PRS = 60% comments + 20% post titles + 20% headlines (−100..+100); `*` = indicative when the comment sample is under 60% of target.
   - **Fallback** when Apify fails or runs out of credits: PRS = `null`. The templates show "—" / "belum terhubung"; for Daily Brief Lite set the quadrant page `axis: "mas"` and keep PRS out of titles and narrative.
4. **MAS** per issue / figure / outlet (headline stance × outlet weight).
5. **Worker on the iMac** (see the daily-run plan): without it, Generate only works in dev.

## Rules to keep

- No sample data in production; no invented numbers; plain wording for officials (`writer.py` `BRIEF`).
- Bakom brand only: never put the client's sample names (e.g. STRAT4POLICY) in the output.
- The reference PDFs are confidential and **not in git**: Kemal shares them as a zip.
- After changing a shared portrait template, re-render the old `daily/media/mbg_20okt.json` fixtures and compare.

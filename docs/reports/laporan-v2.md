# Laporan v2: how to change it

How the on-demand reports on `/laporan` ("Generate laporan") fit together, and what to touch when you add or remove something. Written for whoever continues this work (Erlangga first). Keep it short and up to date when you change the flow.

## How it fits together

```
/laporan card  ──form──▶  generateReportAction  ──insert──▶  report_jobs (queued)
 (web)                    (web, validates input)               │
                                                               ▼
preview + download  ◀──poll/serve──  report_jobs (done)  ◀──  worker: build → narasi → html → pdf
 (web)                                                         (pipeline, iMac in production)
```

| Piece | File |
|---|---|
| Report list, labels, what the user must fill in | `web/src/lib/reports/generate.ts` (`GENERATE`) |
| Card UI (inputs, Generate button, Riwayat) | `web/src/components/reports/GenerateReports.tsx` |
| Input validation, queueing, Terbitkan / review | `web/src/lib/reports/generate-actions.ts` |
| Preview, progress, download | `GeneratePreview.tsx`, `generate-route.ts` |
| Job table | `db/migrations/023_report_jobs.sql` |
| Worker (claims jobs, runs the stages) | `pipeline/bakom_pipeline/reports/worker.py` |
| Data builder per report (DB → JSON) | `BUILDERS` in `worker.py` (to be written) |
| JSON contract per report | `pipeline/tests/fixtures/reports/<kind>_26okt.json` (Analisis Topik: `topik_msci_24okt.json`) |
| Page layouts | `pipeline/bakom_pipeline/reports/templates/pages/` (portrait), `templates/lite/` (Daily Brief Lite), `templates/pejabat/` (Peta Pejabat, 16:9), `templates/topik/` (Analisis Topik, block-based) |
| Charts | `pipeline/bakom_pipeline/reports/charts.py` |
| AI wording: which fields, max length, style rules | `pipeline/bakom_pipeline/reports/writer.py` (`FIELDS`, `KIND_LIMITS`, `BRIEF`) |

## 1. Change what the user must fill in

Today a report asks for nothing (date only), one issue (`input: "issue"`, a dropdown) or one free-text topic (`input: "topic"`). Whatever the user fills in reaches the builder as `job["params"]`: `{"issue": "<issue key>"}` or `{"request": "<text>"}`.

**Remove an input** (e.g. Peta Pejabat for all issues instead of one):
1. `generate.ts`: delete the `input` line of that report.
2. `generate-actions.ts`: nothing to change; without `input`, `params` is `{}`.
3. Builder: stop reading `params`. Old jobs still carry the old params; ignore them.

**Make an existing input required for another report:** add `input: "issue"` (or `"topic"`) to its entry in `GENERATE`. The card shows the field and the action validates it automatically.

**Add a new kind of input** (e.g. a date range, a choice of officials, a "fokus" text):
1. `generate.ts`: extend the type `input?: "issue" | "topic" | "<new>"` and set it on the report.
2. `GenerateReports.tsx`: render the field for that value. Give it a visible label (or `sr-only` plus a placeholder), `required` when it is required, and the house input class `fieldCls`.
3. `generate-actions.ts`:
   - add the field to the zod `form` schema with tight limits (length, allowed values; never trust the browser);
   - check it against real data where possible, as the issue key is checked against `listAllIssues()`;
   - put it in `params` and in the audit `meta`;
   - add a `galat` message in `app/(app)/laporan/page.tsx` (`GALAT`) for the redirect when it is missing or invalid.
4. Builder: read it from `params`, with a sensible default if absent.
5. Test: add a case to `generate.test.ts` (rules) and, if the builder branches on it, a pipeline test.

Free text goes into an LLM prompt. Keep it short (`TOPIC_MAX` = 200), and never pass it to SQL or a shell.

## 2. Add or remove a page in a report

Each report is a list of pages; each page has a `type`, and the template `pages/<type>.html.j2` draws it.

**Remove a page:** drop it from the builder's `pages` list and from the fixture, then update the page-order test (`test_reports_lite.py` / `test_reports_media_v2.py`, `REFERENCE_ORDER`). Leave the template in place if another report uses it.

**Add a page:**
1. Reuse an existing type if one fits; many take optional settings (see the comments at the top of each template).
2. Otherwise add `templates/pages/<new_type>.html.j2`. Copy a similar page, use `_components.html.j2` macros and `chart.*`, and keep everything on one sheet (the renderer logs `terpotong` when a page overflows).
3. Add the page to the fixture and the builder.
4. If it has text the AI should rewrite, add its fields and maximum lengths to `FIELDS` in `writer.py`. A test checks that the reference text fits those limits.
5. Run `python -m bakom_pipeline report --kind <kind> --fixture tests/fixtures/reports/<fixture>.json --out /tmp/x` and look at the PDF.

**Change a field inside a page:** change the template, the fixture and the builder together. They are one contract; the fixture is the example the builder must match.

## 3. Add or remove a report type

**Add:**
1. `generate.ts`: add to `GENERATE_KINDS` and `GENERATE` (label, page count/format, description, `ready`, optional `input`).
2. `db/migrations/0xx_*.sql`: widen the `report_jobs.kind` CHECK (new migration; never edit 023).
3. `render.py`: add to `REPORTS` (file name, footer, `dir` for its own frame if needed). Add it to the CLI `--kind` choices in `cli.py`.
4. Templates, fixture, builder, `writer.py` fields, tests: as in section 2.
5. Keep `ready: false` until it renders correctly; the card then shows a disabled "Segera" button.

**Remove (or hide):** set `ready: false` to hide it without losing history, or remove it from `GENERATE` and `GENERATE_KINDS`. Leave the CHECK in place so old jobs stay valid.

## 4. Rules to keep

- **No sample data in production.** Fixtures stand in for missing builders only with `BAKOM_REPORTS_SAMPLE=1` (dev); the preview then shows a "Data contoh" chip.
- **No invented numbers.** The writer drops any rewritten sentence containing a number that is not in the data. Put every figure the text may mention into the report data.
- **Plain wording for officials:** see the style rules in `writer.py` `BRIEF` (short sentences, PRS/MAS spelled out on first use, numbers with units, recommendations start with who acts and when).
- **Peta Pejabat statement cards** show the article screenshot when the builder sets `card.screenshot` (a data URI from `reports/screenshots.py`: `headline_shots` crops each article from its headline down, 4 pages at a time, 90 s for all cards); without it (no direct URL, page failed, no matching headline, over budget) the card shows a text crop (outlet + headline). `BAKOM_REPORTS_SCREENSHOTS=0` turns capture off (tests, CI); unset, it runs only when system Chrome is installed. Set `data.params.issue` to a short display name ("karhutla"): it names the file.
- **PRS needs comment data (Apify).** When it is missing, builders set PRS to `null`. The templates then show "—" / "belum terhubung", and the Daily Brief Lite quadrant switches to `axis: "mas"`.
- **Access:** a generated report is private to its requester until Terbitkan; a reviewer other than the requester publishes it. Every generate, submit, review and download is audited. New actions must keep these checks.
- **Analisis Topik pages are blocks, not page types.** Each page is `t_cover` (page 1, counted in the page total) or `t_section`, holding a list of blocks: `p`, `bullets`, `numbered`, `callout`, `quote`, `kpis`, `table`, `chart` (`lines` | `bars` | `hbars` | `radial`), `cols`, `boxes`, `cards`, `sources`. The block list and its options are at the top of `templates/topik/_blocks.html.j2`. Text takes `**bold**`, `*italic*` and `^1,2^` source numbers. The builder chooses which blocks a topic needs from `params.request`. The writer rewrites only narrative blocks (`TOPIK_BLOCKS` in `writer.py`); tables, quotes, captions and sources stay as the builder wrote them. Keep the brand Bakom: never put the client's sample names in the output.
- **The old daily PDFs** (20 Okt format: `daily`, `media`, `mbg`) share page types with v2. After changing a shared template, render `tests/fixtures/reports/{daily,media,mbg}_20okt.json` and compare with before.

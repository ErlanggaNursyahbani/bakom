# Bakom COMINT pipeline

Pulls Indonesian national news, labels it, and scores the Viral Meter per issue into the same
Postgres the web app reads (`bakom_dev`). Three steps, each recorded in `pipeline_runs`:

```
ingest  RSS (28 outlet feeds) + GDELT DOC 2.0  ->  data/raw/<source>/<WIB date>.jsonl  ->  articles, series
label   Jev (TypeSafe System One) or keyword stub ->  articles.stance / sentiment / issue_key
score   Viral Meter per issue over the last 24 h  ->  editions + issue_snapshots (pipeline edition)
```

## Setup

```bash
cd pipeline
python3 -m venv .venv
.venv/bin/pip install -e '.[dev]'
```

Environment:

| Variable | Where | Notes |
|---|---|---|
| `DATABASE_URL` | process env, else `web/.env.local` | the app's database (`bakom_dev`) |
| `TEST_DATABASE_URL` | same | only for `tests/test_db.py` (`bakom_test`, rolled back) |
| `TYPESAFE_API_KEY` | **process env only** | never read from a file, never printed or logged. Unset = stub labels |

## Run

```bash
.venv/bin/python -m bakom_pipeline run                       # ingest -> label -> score, last 24 h
.venv/bin/python -m bakom_pipeline run --since 3d            # wider pull window (score stays 24 h)
.venv/bin/python -m bakom_pipeline run --dry-run             # pulls + raw files, no DB writes
.venv/bin/python -m bakom_pipeline run --steps label,score   # subset of steps
.venv/bin/python -m bakom_pipeline status                    # last runs, sources, article counts
```

`run` prints one JSON result per step and exits 1 when a step failed. A failed step never stops
the next one; its `pipeline_runs` row carries the error. A run takes 4–9 minutes, almost all of
it GDELT's rate limit (one call every 10 s, 2 calls per issue).

Schedule (hourly is enough; each run refreshes today's pipeline edition):

```cron
5 * * * * cd /path/to/bakom/pipeline && .venv/bin/python -m bakom_pipeline run >> /var/log/bakom-pipeline.log 2>&1
```

The steps are plain functions (`ingest.run`, `label.run`, `score.run`), so wrapping them in a
Prefect flow later is a few lines; Prefect is not a dependency.

## Sources

- **RSS** (`bakom_pipeline/sources/rss.py`): 28 public feeds, each verified to answer with a fresh
  feed on 21 Oct 2026: Antara (+ English), Detik (news, finance), Tempo, CNN Indonesia (nasional,
  ekonomi), CNBC Indonesia (news, market), Republika, Liputan6 (news, bisnis), Kumparan, Okezone
  (2), Tribunnews, Media Indonesia, Kontan (2), Sindonews (2), Viva, JPNN, iNews, Katadata, RRI,
  BBC Indonesia, Mongabay Indonesia. Dead or blocked and therefore dropped: Kompas, Bisnis,
  The Jakarta Post, Jakarta Globe, Suara, Merdeka, Tirto, IDN Times, Beritasatu, Kompas TV, Jawa
  Pos, Pikiran Rakyat, Medcom, Metro TV and others (list in the module docstring). Each feed is
  its own `source_status` row (`rss:<slug>`).
- **GDELT** (`bakom_pipeline/sources/gdelt.py`): per issue, the keyword set in `issues.py` as
  `(… OR …) sourcecountry:indonesia`: `artlist` (articles in the `--since` window) and
  `timelinevolraw` (7-day volume, stored as series `issue:<key>:gdelt_articles`). This covers the
  outlets whose feeds are dead. GDELT throttles per IP; the client spaces calls 10 s apart, backs off
  15/30/60/120 s on HTTP 429 or GDELT's plain-text notice, then skips GDELT for the rest of the run.
  A partial failure updates both `last_ok_at` and `last_error_at` of `source_status.gdelt`, so the
  health page can show "degraded".

Every raw pull is appended to `data/raw/<rss|gdelt>/<WIB date>.jsonl` as it arrives (gitignored).
Files older than 30 days are deleted at the start of each ingest (`docs/ops/klasifikasi-data.md`).

## What gets written

**`articles`**: `source` = `pipeline:rss` | `pipeline:gdelt`, `raw_id` = canonical URL (https, no
tracking params, no AMP/trailing slash). Dedupe is by canonical URL, within a run and against the
table (`on conflict (url)`); seed and manual articles are never modified. Titles and snippets are
stripped of HTML, `@handles`, e-mail addresses and phone numbers before storage. `provenance`:

```jsonc
{
  "feed": "detik-news",              // RSS slug, or
  "gdelt_issues": ["karhutla"],      // issues whose GDELT query found it (merged across queries)
  "fetched_at": "2026-10-21T08:52:00+00:00",
  "label": {                         // written by the label step
    "model": "jev-1.13.0",           // or "stub"
    "about_government": 0.93,        // Jev's probability the article is about the government
    "issue_conf": 0.88,
    "issue_from": "jev",             // jev | keyword (stub) | gdelt (hint fallback) | null
    "at": "…"
  }
}
```

**Consumers: filter stub labels.** With no key the stub writes `stance`, `stance_conf` and
`issue_key` but never `sentiment`. A stub stance is a smoke test, not a judgement. Any statistic
built on stance must use `provenance->'label'->>'model' <> 'stub'`. The issue assignment from the
stub is a whole-word keyword match and is fine to count. With a key, the next run relabels every
stub row.

**`series`**: `issue:<key>:gdelt_articles` (GDELT volume per UTC bucket, with a `series_meta`
row) and `issue:<key>:vm` (one point per score run).

**`editions` + `issue_snapshots`**: see Score.

## Label (Jev)

`label.py` ports the request/response shapes of `orbita/ops/stance.py` and `classify.py`: one POST
to `https://api.typesafe.ai/v1/systemone` per article, model pinned to `jev-1.13.0`, state
`{outlet, title, snippet}`, three questions answered in parallel:

- `stance` (score, 5 levels against … with the government) -> expected level mapped to -1..+1;
  `sentiment` = positif ≥ 0,25, negatif ≤ −0,25, else netral (Jev only)
- `about_government` (noul)
- `issue` (choice over the active `issues`, descriptions from `issues.py`, plus "none of these");
  below 0,5 confidence it falls back to the GDELT hint

Six calls run at once; 429/5xx are retried with backoff. Error messages carry the API's response
body, never the request, so the key cannot leak.

## Score (Viral Meter)

Same formula as `web/src/lib/viral.ts`: **VM = 0,6 × indeks viral + 0,4 × momentum + bonus pemicu**.

- indeks viral = mean of `log1p(x)/log1p(ref)×100` over: pipeline articles about the issue in 24 h
  (ref 150) and distinct outlets (ref 20). GDELT volume is shown in the components but not scored:
  its Indonesian coverage is too thin (6 BBM articles in 7 days vs 29 in 24 h from the feeds)
- momentum = `50 + 25·log2((24 h + 1)/(daily mean of the 6 days before + 1))` from the GDELT
  timeline, clamped 0–100. With no GDELT baseline, or one under 3 articles a day, it is 50 and the
  snapshot says `momentum_basis: none`
- bonus pemicu = 5 when the last 24 h is ≥ 3× the baseline and ≥ 10 articles; `trigger` then reads
  "Lonjakan pemberitaan 3,4x rata-rata harian 6 hari sebelumnya (GDELT)"
- tier and level from the `viral_meter` setting (same rules as viral.ts). `% kontra`/`% pro` only from
  ≥ 10 Jev-labelled government articles; otherwise null, and so is the level
- `online_share` = issue's share of all issue-tagged pipeline articles in the window
- `vm_prev` = the previous **pipeline** edition only. The seeded editions were scored by analysts
  with another method, so a delta against them would not mean anything.

Gate: an issue needs ≥ 3 articles; the edition needs ≥ 150 pipeline articles in the window and ≥ 5
issues, or nothing is written (`skipped` says why). The edition date is the WIB date of the run;
its row gets `provenance.pipeline = 'score'` and a `window` label. A date whose edition the pipeline
did not create (the seeded 2026-10-20, anything manual) is never written. A rerun on the same day
replaces that day's pipeline snapshots. Each snapshot's `provenance` holds every component.

## Tests

```bash
.venv/bin/python -m pytest -q
```

No network: feeds, GDELT and Jev are fixtures or `httpx.MockTransport`. `tests/test_db.py` runs
ingest-upsert → label (stub) → score against `bakom_test` inside one transaction that is always
rolled back (skipped when `TEST_DATABASE_URL` is unset or unreachable).

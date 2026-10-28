# Bakom COMINT pipeline

Pulls Indonesian national news, labels it, and scores the Viral Meter per issue into the same
Postgres the web app reads (`bakom_dev`). Three steps, each recorded in `pipeline_runs`:

```
ingest  RSS (28 outlet feeds) + GDELT DOC 2.0  ->  data/raw/<source>/<WIB date>.jsonl  ->  articles, series
        + Google News search (15-minute job)
label   Jev (TypeSafe System One) or keyword stub ->  articles.stance / sentiment / issue_key
score   Viral Meter per issue (news 24 h, posts 24 h, video 48 h, 6 h momentum) ->  editions + issue_snapshots (pipeline edition)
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
| `APIFY_TOKEN`, `BAKOM_APIFY_ENABLED` | **process env only** | both needed for `apify` (see Apify (terkunci)) |
| `CITIZEN_HMAC_KEY` | process env, else `web/.env.local` | pseudonym key, ≥ 32 bytes; `apify` refuses without it |

## Run

```bash
.venv/bin/python -m bakom_pipeline realtime                  # RSS (conditional GET) -> label + score if new
.venv/bin/python -m bakom_pipeline search                    # Google News + GDELT, last hour -> label + score if new
.venv/bin/python -m bakom_pipeline freeze                    # close today's edition (07.00 -> 07.00 WIB)
.venv/bin/python -m bakom_pipeline run                       # ingest -> discover (max. every 6 h) -> label -> score, last 24 h
.venv/bin/python -m bakom_pipeline run --since 3d            # wider pull window (score stays 24 h)
.venv/bin/python -m bakom_pipeline run --dry-run             # pulls + raw files, no DB writes
.venv/bin/python -m bakom_pipeline run --steps label,score   # subset of steps
.venv/bin/python -m bakom_pipeline status                    # last runs, sources, article counts
.venv/bin/python -m bakom_pipeline backfill --days 7         # rebuild the last 7 days (see Backfill)
.venv/bin/python -m bakom_pipeline rescore [--dry-run]       # re-tag issues, re-score every pipeline edition (see Calibration)
.venv/bin/python -m bakom_pipeline discover [--dry-run] [--as-of 2026-10-26T07:00+07:00]  # new issues from the last 48 h (discover.py)
.venv/bin/python -m bakom_pipeline media-sync --days 7      # /media rows of the last 7 editions, no PDF (or --date D, --kind media|mbg)
```

Every command prints one JSON result per step and exits 1 when a step failed. A failed step never
stops the next one; its `pipeline_runs` row carries the error. `run` takes 4–9 minutes, almost all
of it GDELT's rate limit (one call every 10 s, 2 calls per issue); the scheduler uses the jobs below.

## Schedule (`serve`)

`bakom-pipeline serve` registers four Prefect deployments on the self-hosted server (never Prefect
Cloud; `serve` refuses it), cron in Asia/Jakarta, each with concurrency 1 (a run still going when the
next is due cancels the new one):

| Deployment | Cron | Command | What |
|---|---|---|---|
| `realtime` | `*/5 * * * *` (`BAKOM_RSS_INTERVAL_MIN`, default 5) | `realtime` | RSS with conditional GET; label + rescore only when new articles came in |
| `sources-15m` | `*/15 * * * *` (`BAKOM_SEARCH_INTERVAL_MIN`, default 15) | `search` | Google News + GDELT over the last hour; label + rescore when new |
| `daily-freeze` | `0 7 * * *` | `freeze` | last RSS pull, then edition D scored at as_of D 07.00 (window D−1 07.00 → D 07.00) |
| `retention` | `30 2 * * *` | `retention` | see `docs/ops/klasifikasi-data.md` |

All writes happen under one DB lock (`pg_try_advisory_lock`), so jobs never write at the same time:
`realtime` skips a beat when the lock is taken; `search` pulls first without the lock and then waits up
to 4 minutes for it; `freeze` waits up to 10 minutes and fails the flow run if it never gets it.

- **realtime**: each feed is asked with its last `ETag` / `Last-Modified` (kept in
  `data/raw/rss_validators.json`; losing the file costs one full fetch per feed), so an unchanged
  feed costs one 304. Only 9 of the 28 feeds send validators (Antara ×2, CNN ×2, CNBC ×2, Media
  Indonesia, Viva, Mongabay), and CNN/CNBC/Viva stamp `Last-Modified` with the current time, so most
  feeds still answer 200; their items are checked against `articles.url` in one query and only new
  rows are inserted. Nothing new: no label, no score, about 1 s wall / 1 s CPU. `pipeline_runs`
  `ingest` row: `meta.not_modified` (304s), `meta.changed` (200s), `rows_in` (items in the last 24 h
  from changed feeds), `rows_out` (new articles). A 304 feed keeps its `source_status.items_24h`.
  Label takes the newest 500 unlabelled articles per run.
- **search**: Google News RSS search `<issue keywords as an OR query> when:1h` per issue (same
  client, spacing and 429 handling as the backfill, 5-minute cap) and GDELT `artlist` over 60 min per
  issue (same throttled client; a rate-limited GDELT is skipped for the run and `source_status.gdelt`
  shows the error). GDELT's 7-day volume timeline (momentum baseline) is pulled only in the first
  search run of each hour. Rows already in `articles` by canonical url are skipped, and a Google News
  row whose (title, outlet) any pipeline article already has is dropped, so Google News does not
  double-count RSS stories. The one-hour window spans four runs, so a skipped run loses nothing.
  `pipeline_runs` row `search` (`meta.pull_s`, `gnews_rows`, `gdelt_rows`, errors); `source_status`
  `gnews` / `gdelt` with `items_24h` counted from `articles`.
- **Editions**: edition D covers D−1 07.00 → D 07.00 WIB. A score at or before 07.00 writes today's
  edition, a later one tomorrow's: the 07.00 freeze closes edition D, and the 5-minute runs after it
  build edition D+1 (rolling last 24 h) until the next freeze. Curated editions are never written.

## Backfill

The RSS feeds only hold their newest items, so `run` cannot fill past days. `backfill --days N
[--dry-run] [--limit 20000]` (N ≤ 30) rebuilds the N editions before today from sources that can be
queried by date, as three `pipeline_runs` rows with `flow = 'backfill'` and `meta.step` =
ingest | label | score. It takes the same DB lock as `run` (scheduled jobs skip meanwhile, so run it
away from 07.00 WIB; a backfill started during a run exits 1). About 30 minutes for 7 days, almost all GDELT spacing.

- **ingest**, per WIB day from today−N−1 to today−1 and per active issue:
  - Google News RSS search, `<issue keywords as an OR query> after:D before:D+1`, `hl=id&gl=ID`.
    Google's day boundary is not WIB (a query for D returns D and D+1 UTC), and a query returns at
    most 100 items, so busy issues are capped per day; overlapping pulls dedupe. One request every
    1,5 s, retries 5/10/20 s on 429/5xx, a 20-minute cap on the whole pull, a persistent 429 stops
    Google News for the run. `source = 'pipeline:gnews'`. The item link is a Google redirect whose
    id is encrypted, so `url` is that redirect without `?oc=5` (the publisher URL is not fetched;
    publisher pages are never crawled); `provenance` keeps `gnews_link` (as given), `source_url`,
    `source_domain` and `gnews_issues` (the query's issue, used by label as an issue hint like
    `gdelt_issues`; `issue_from` then reads `gdelt`, meaning "search hint"). The outlet comes from
    the item's `<source>`, mapped to our outlet names by domain. A Google News row whose
    (title, outlet) a pipeline article already has is dropped, so RSS/GDELT articles are not
    counted twice.
  - GDELT `artlist` with `startdatetime/enddatetime` for the same WIB day, plus `timelinevolraw`
    per issue back to 7 days before the first day, so momentum has a baseline. The timeline is asked
    in exact 7-day windows, the span `run` uses, because a longer span comes back in daily buckets
    that would double-count against the hourly points already in `series`; a non-hourly answer is
    rejected. Same throttled client as `run`; when GDELT stays rate-limited the rest of its calls
    are skipped, `source_status.gdelt` records the error and the backfill goes on with Google News.
  - Raw pulls go to `data/raw/gnews/` and `data/raw/gdelt/` (WIB fetch date, each record carries
    `day` and `issue`). `source_status` rows `gnews` and `gdelt` are updated.
- **label**: the normal label step (stub without `TYPESAFE_API_KEY`).
- **score**: one edition per day D in today−N .. today−1, oldest first: window D−1 07.00 →
  D 07.00 WIB, `as_of` = D 07.00 WIB (`score.run(as_of=…)`), `vm_prev` from the previous pipeline
  edition. The gates are the normal ones and count only that window. An edition the pipeline did
  not create (the curated 2026-10-20) is never touched and is reported as skipped. A rerun replaces
  that day's pipeline snapshots; articles dedupe on `url`, so reruns add nothing twice. Rescoring
  a day that already has a pipeline edition (e.g. one scored by the old hourly run at another
  time of day) replaces it with the 07.00 window; its old `issue:<key>:vm` point stays in `series`.

The output lists per pull day the rows per source, and per edition the pipeline articles in the
window, how many have an `issue_key`, and whether the edition was written or why it was skipped.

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

**`articles`**: `source` = `pipeline:rss` | `pipeline:gdelt` | `pipeline:gnews` (backfill), `raw_id` = canonical URL (https, no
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
row) and `issue:<key>:vm` (one point per issue per edition: a rescore replaces the edition's earlier point).

**`editions` + `issue_snapshots`**: see Score.

**`/media` dashboard rows** (`reports/media_sync.py`; `report --kind media|mbg --store` writes them for its date, `media-sync`
without a PDF): per pipeline edition D and scope (`media` → `umum`, `mbg` → `mbg`) the `clusters` (keys and names from
`reports/clusters.py`, `share_pct`, Score Narasi Positif, top positive/critical headline) and the top 20 `outlet_stats`
(articles, score, volume rank, note), with `provenance = {"pipeline": "media-sync", "report", "n", "labelled", "pos",
"neu", "neg"}`, plus the report timeline's daily `series` points `ms-score-narasi-harian` / `ms-volume-berita-harian`
(media) and `mbg-score-narasi-harian` / `mbg-volume-medsos-harian` (mbg; Apify posts per day), `ts` = the WIB day 00.00,
no point on a day without labelled articles (score) or items (volume). Curated data is never touched: no write for a
curated edition, a scope with a curated cluster/outlet row on D is skipped, and a series point is only replaced when its
`provenance` (migration 022) has `pipeline`. One transaction per date, under the run lock; reruns replace the pipeline's
own rows.

## Label (Jev)

`label.py` ports the request/response shapes of `orbita/ops/stance.py` and `classify.py`: one POST
to `https://api.typesafe.ai/v1/systemone` per article, model pinned to `jev-1.13.0`, state
`{outlet, title, snippet}`, three questions answered in parallel:

- `stance` (score, 5 levels against … with the government) -> expected level mapped to -1..+1;
  `sentiment` = positif ≥ 0,25, negatif ≤ −0,25, else netral (Jev only)
- `about_government` (noul)
- `issue` (choice over the active `issues`, descriptions from `issues.about` / `issues.py`, plus "none of these");
  below 0,5 confidence it falls back to a search hint, only when that issue's keywords occur in the text (see Issue tagging)

Six calls run at once; 429/5xx are retried with backoff. Error messages carry the API's response
body, never the request, so the key cannot leak.

## Score (Viral Meter)

The client's reference method (Daily Brief Lite 26 Okt 2026, "Cara membaca Viral Meter"; STRAT4POLICY
Metodologi). Same formula as `web/src/lib/viral.ts` (`computeVm`, `logScale`, `viralIndex`, `momentumOf`);
both read the versioned setting `viral_calibration`, and `tests/fixtures/vm_vectors.json` is checked by pytest
and vitest so the two cannot drift:

**VM = 0,6 × indeks viral + 0,4 × momentum + 5 bila ada pemicu terjadwal**, clamped 0–100

- indeks viral = mean of three log components, each against the **board** (the issues scored in the edition,
  "dinormalisasi terhadap papan"): `n(x) = 100 · ln(1 + x) / ln(1 + board max)`
  - berita 24 jam: **unique (lower(title), lower(outlet))** pipeline articles tagged to the issue
  - unggahan 24 jam: `social_posts` of the issue, every platform
  - interaksi video 48 jam: likes + comments + shares of the issue's TikTok and YouTube posts and Instagram
    posts with a view count (Reels), as recorded when fetched
  An issue without videos gets 0 for that component (the reference: "belum punya video segar, sehingga Viral
  Meter-nya cenderung lebih rendah"); a component no issue has (social not pulled) is left out of the mean
- momentum = `50 + 25·log2((n 6 jam + 1)/(n 6 jam kemarin + 1))`, clamped: posts in the last 6 h vs the
  same 6 h yesterday (`momentum_basis: posts`). Under 10 posts in the two windows together it uses the
  issue's articles in the same windows (`articles`), under 10 of those too it is 50 (`none`). While the
  Apify pull is capped (100 posts per platform per day) most issues fall back to articles
- bonus pemicu = 5 for a **scheduled** trigger: `viral_calibration.triggers` = `[{issue, from, to, label}]`
  (an analyst adds a sidang, an aksi, a deadline; `to` defaults to `from`). A surge (≥ 3× yesterday's 6 h
  volume and ≥ 10) is written to `trigger` as text ("Unggahan 6 jam terakhir 196 (kemarin 28)"), no bonus
- posts keep the `issue_key` the Apify connector gave them; one without is matched on its text and hashtags
  with `issues.match_issues` over the active issues
- tier and level from the `viral_meter` setting (same rules as viral.ts, 55/72 unchanged). `% kontra`/`% pro`
  only from ≥ 10 Jev-labelled government articles; otherwise null, and so is the level
- `online_share` = the issue's share of tagged articles in percent; `vm_prev` = the previous **pipeline**
  edition only (the seeded editions were scored by analysts with another method)
- each snapshot's `provenance` holds the counts (`articles`, `outlets`, `posts`, `video_interactions`,
  `video_posts`), the 0–100 `scores` per component, `board_max`, `viral_index`, `momentum`,
  `momentum_basis`, `momentum_6h`/`momentum_6h_prev`, `trigger_bonus`, `formula` and `calibration_version`.
  GDELT's 24 h volume stays as `gdelt_24h` for reference only
- officials, K/L and outlets (Peta Pernyataan) get an estimate (*), `score.estimate_vm`: the reference's
  "separuh dari jumlah berita, separuh dari unggahan percakapan (skala log)" against the board's top issue

Where the reference is silent (assumptions): the +1 in the momentum ratio, `ln(1 + x)` over the board max as
the "log-normal" scale, interactions without views, the article fallback for momentum and its minimum of 10.

### Calibration

The v1 fit (base 17,7 · span 82,4 · wViral 0,5 over shares against trailing percentiles, fitted to the curated
2026-10-20 edition; migration 015) was replaced by the reference method in migration 025. A stored
`viral_calibration` without `"method": "reference-2026-10"` is ignored by both pipeline and web (defaults used),
so the code works before and after 025 runs.

To change the calibration: a migration that writes a new `viral_calibration` version (and the same numbers
in `DEFAULT_CAL`, `DEFAULT_VIRAL_CALIBRATION` and `tests/fixtures/vm_vectors.json`), then
`python -m bakom_pipeline rescore`. `rescore` takes the run lock, re-tags issues (below), and re-scores every
pipeline edition oldest first at its own `as_of` (a pre-07.00-rule rolling edition at its D 07.00), inside
transactions with `SET LOCAL bakom.suppress_notifications = 'on'`, so the issue alerts of migration 014 do
not fire for a change of method. Curated editions are never written.

### Issue tagging

`issues.match_issues` is the only tagger: case-insensitive, whole words (short acronyms such as mbg, bbm,
kpk, ckg never match inside a word), multi-word keywords as phrases (any whitespace between the words).
The stub labeller takes the top keyword match for every source (RSS included). A Google News / GDELT
search hint (`gnews_issues`, `gdelt_issues`) only tags an article when that issue's keywords occur in its
title or snippet; the query hit alone no longer counts. A Jev choice (with a key) is kept as Jev made it.
`rescore` ran `label.retag` on bakom_dev on 22 Okt: 12.806 labelled pipeline articles, 1.023 lost their
search-hint tag (no keyword in the title), 1 moved to another issue, the rest kept theirs.

Gate: an issue needs ≥ 3 articles; the edition needs ≥ 150 pipeline articles in the window and ≥ 5
issues, or nothing is written (`skipped` says why). The edition date is `score.edition_date(as_of)`:
D for an as_of in (D−1 07.00, D 07.00] WIB (see Schedule);
its row gets `provenance.pipeline = 'score'` and a `window` label. A date whose edition the pipeline
did not create (the seeded 2026-10-20, anything manual) is never written. A rerun on the same day
replaces that day's pipeline snapshots. Each snapshot's `provenance` holds every component.

## Apify (terkunci)

Public posts from six platforms into `social_posts` (`bakom_pipeline/apify.py`), one platform per run
(`--platform tiktok|instagram|x|facebook|youtube|threads`):

| Platform | Actor | Searches by | Date filter sent to the actor |
|---|---|---|---|
| TikTok | [`clockworks/tiktok-scraper`](https://apify.com/clockworks/tiktok-scraper) | keyword | `oldestPostDateUnified` (days back, paid add-on) |
| Instagram | [`apify/instagram-hashtag-scraper`](https://apify.com/apify/instagram-hashtag-scraper) | hashtag | none |
| X | [`apidojo/twitter-scraper-lite`](https://apify.com/apidojo/twitter-scraper-lite) | keyword (exact phrase) | `since:` / `until:` in the query (UTC days) |
| Facebook | [`apify/facebook-posts-scraper`](https://apify.com/apify/facebook-posts-scraper) | **public Pages in `apify.FACEBOOK_PAGES`**, not keywords | `onlyPostsNewerThan` (paid add-on) |
| YouTube | [`streamers/youtube-scraper`](https://apify.com/streamers/youtube-scraper) | keyword, regular videos only | `dateFilter` hour/today/week/month/year |
| Threads | [`webdata_labs/threads-scraper`](https://apify.com/webdata_labs/threads-scraper) | keyword (max 20 per run) | `postedAfter` (ISO time) |

Facebook: no Store actor documents a keyword search over public posts with known output fields
(`apify/facebook-search-scraper` mentions posts, but its post fields, `searchType` values and date filter
are undocumented), so Facebook reads the Pages Bakom lists in `apify.FACEBOOK_PAGES` and tags their
posts with the issue keywords. It refuses until that list is filled. It does not see citizens' posts.

**Scraping X and Facebook breaches their Terms of Service** (and Meta's for Threads and Instagram);
Bakom must accept that in writing before the first run of those platforms.

Every run costs money, so the command is locked:

- it refuses unless `BAKOM_APIFY_ENABLED=1` **and** `APIFY_TOKEN` are set (process env only; the runner
  reads the token from the Keychain item `bakom-apify`), also for `--dry-run`;
- `--max-items` is required, 1..500, and is sent to Apify as `maxItems` plus `maxTotalChargeUsd` = the
  estimate below (at least $0.50, Apify's minimum per run), so Apify itself stops the run at that cost;
- `--dry-run` reads the active issues from the DB and prints actor, input, window, estimated cost and
  whether the pseudonym key is usable. It makes no call to Apify;
- it is **not** on the Prefect schedule.

One-time setup, the pseudonym key (keep it: a new key breaks the link between old and new pseudonyms):

```bash
security add-generic-password -s bakom-citizen-hmac -a bakom -w "$(openssl rand -base64 32)"
```

`run-with-keys.sh` exports it as `CITIZEN_HMAC_KEY`. Without it a real run stops before calling Apify.

One capped pull, from the repo root (dry run first, then the same command without `--dry-run`):

```bash
BAKOM_APIFY_ENABLED=1 pipeline/run-with-keys.sh apify --platform tiktok --max-items 100 --dry-run
BAKOM_APIFY_ENABLED=1 pipeline/run-with-keys.sh apify --platform tiktok --max-items 100
```

`--since` sets the window (default `24h`; `7d` for a 7-day backfill) and goes to each actor's own date
filter (table above; TikTok's is days back +1 for the first calendar day, YouTube's the narrowest
preset that covers the window). Every platform also drops items published before the window start when
mapping (they are still paid for and kept in the raw file); for Instagram that is the only filter.

Estimated cost, read on 2026-10-23 from each actor page. Free-plan rates are the highest tier, so for
those actors the estimate is an upper bound; paid plans are cheaper.

- TikTok (Free): $0.005 per run + $0.003 per result + $0.001 per result for the date filter.
- Instagram (Free, actor FAQ): $2.60 per 1,000 results.
- Facebook (README): $5 per 1,000 posts + $2 per 1,000 for the date filter.
- YouTube (Free, actor FAQ): $0.004 per video.
- Threads (Free tier, README): $3.00 per 1,000 posts, no start fee.
- X (README pricing table): $0.016 per query + per tweet $0.0004 (≤ 5 queries in the run), $0.0008
  (6–10), $0.0012 (11–30), $0.0016 (31–100). These are paid-plan rates: **on the Free plan this actor
  only runs in demo mode (5 runs a month, 10 items each), so X needs a paid Apify plan.** The table
  assumes 16 queries (today's 16 issues); fewer active issues cost less.

| `--max-items` | TikTok | Instagram | X (16 queries) | Facebook | YouTube | Threads |
|---|---|---|---|---|---|---|
| 100 | $0.41 | $0.26 | $0.38 | $0.70 | $0.40 | $0.30 |
| 480 (7-day backfill, 30 per active issue) | $1.93 | $1.25 | $0.83 | $3.36 | $1.92 | $1.44 |
| 500 (ceiling) | $2.01 | $1.30 | $0.86 | $3.50 | $2.00 | $1.50 |

`maxTotalChargeUsd` is the estimate (raised to Apify's $0.50 minimum per run for a small run), so a costlier rate than the one above ends the run early (fewer
items, never more cost).

Input: one query per active issue (its first keyword in `issues.py`; for Instagram the keyword without
spaces as a hashtag; for X the keyword as an exact phrase), `max-items ÷ issues` results each (X: one
`maxItems` for the run). Threads takes at most 20 queries and returns about 20 posts per query whatever
`maxPosts` says. Facebook: `max-items ÷ Pages` posts per Page. Video, cover, subtitle downloads and
YouTube Shorts/streams are off.
Flow: start the run, poll until it ends (30 min cap), read its dataset, write
`data/raw/apify/<platform>/<WIB date>_<run id>.jsonl` (only the mapped fields, handles pseudonymised,
pruned after 7 days by `retention`), then upsert `social_posts` (a post seen again gets fresh metrics).
`pipeline_runs` row `apify` (meta: platform, actor, window, estimate, Apify run id/status);
`source_status` `apify:<platform>`.

Privacy: `author_hash` = HMAC of the handle for everyone (YouTube: the channel's `@handle` or channel
id, never its display name; Facebook: the Page slug). `author_handle` only for verified accounts
(TikTok and Threads verified flag; X legacy, business or government check, not a bought blue check),
the Pages in `apify.FACEBOOK_PAGES`, or handles in `apify.PUBLIC_HANDLES` (officials, institutions,
media; empty until Bakom reviews a list). Captions lose @mentions, e-mails and phone numbers. Raw files
keep only the mapped fields plus `authorMeta {name, verified}` (pseudonymised), never display names,
avatars, user ids, mentions lists or comments, and no X/Facebook/Threads post URL (those carry the
handle). Links stored for a citizen carry no handle: TikTok `/embed/v2/<id>`, X `x.com/i/web/status/<id>`,
Threads `threads.net/t/<code>`, YouTube `watch?v=<id>`, Instagram `/p/<code>/`; Facebook has no
handle-free form, so a citizen's Facebook link is dropped (`url` NULL). `issue_key` comes from the news keyword matcher
(`issues.match_issues`) over caption + hashtags. Stance labelling (Jev) does not read `social_posts` yet.

To schedule it later: add a flow in `flows.py` that calls
`_cli("apify", "--platform", "<platform>", "--max-items", "<n>")`, give it a cron in `schedules()`, and set
`BAKOM_APIFY_ENABLED=1` and `APIFY_TOKEN` on the pipeline service (compose). The runbook plans 04.30 and
16.30 WIB (`docs/ops/runbook-harian.md`). Decide the daily budget first.

## Komentar PRS (nonaktif)

`comments` (`bakom_pipeline/comments.py`) pulls comments on the top posts per issue into `social_comments`
(migration 026) for PRS. **Off by default**: while settings `prs_comments.enabled` is false it logs "PRS komentar
nonaktif" and exits 0 with no HTTP; `run-daily.sh` calls it after the Apify post pulls and never stops on it.

- Plan: posts of the last 48 h with an active issue, ranked per issue by comment count; `per_issue` (200) comments
  spread over them, at most `per_post` (20) each and never more than the post has. Posts pulled < 20 h ago are skipped.
- Actors (Bronze prices, 2026-10-28): TikTok `clockworks/tiktok-comments-scraper` $0.001/comment, Instagram
  `apify/instagram-comment-scraper` $0.0023, YouTube `streamers/youtube-comments-scraper` $0.0015 (min charge
  $0.50 per run), Threads `futurizerush/threads-replies-scraper` $0.0025/item + $0.005/run, X
  `apidojo/twitter-scraper-lite` one `conversation_id:` query per post ($0.016) + per tweet by tier, Facebook
  `apify/facebook-comments-scraper` $0.002 (not in the default platforms: no citizen Facebook posts).
- Cost: every run carries `maxTotalChargeUsd` = its estimate; the collector stops before a run that would take the
  day's committed spend (pipeline_runs flow `comments`) past `max_usd_day` (8).
- Comments are stored raw and pseudonymised (author_hash, no handle, mentions/e-mails/phones removed); the cleaning
  rules (3 per account, 20 per post, template "B" / irrelevant "I") apply when they are labelled and scored.

```bash
pipeline/run-with-keys.sh comments --dry-run --as-of 2026-10-27T07:10+07:00   # plan + USD, no HTTP, no token
```

Switch on (after budget approval): apply migration 026, then
`UPDATE settings SET value = jsonb_set(value, '{enabled}', 'true'), version = version + 1 WHERE key = 'prs_comments';`
The daily LaunchAgent (`com.bakom.daily-report`) already runs the step; nothing else changes.

## Tests

```bash
.venv/bin/python -m pytest -q
```

No network: feeds, GDELT, Jev and Apify are fixtures or `httpx.MockTransport`. `tests/test_db.py` runs
ingest-upsert → label (stub) → score against `bakom_test` inside one transaction that is always
rolled back (skipped when `TEST_DATABASE_URL` is unset or unreachable).

# Known issues: must be fixed before go-live

Collected from the ops/compliance review (`docs/ops/checklist-keamanan.md`). The integration and fix agents work through this list. Tick an item off only once it is fixed and tested.

- [ ] **Audit-log tamper resistance.** Use separate DB roles: the app role can INSERT/SELECT `audit_log` but cannot ALTER/DROP the table or its append-only trigger, and migrations run as the owner role. Add a daily job that exports the latest chain hash outside the DB (an object-storage file with Object Lock, or at minimum a file outside the DB). Checklist 4.16, 4.36.
- [ ] **Password policy per ASVS 5.0.** Minimum length 12 (8 hard minimum per ASVS, keep 12), no composition rules, and check passwords against a breached/common-password list stored locally (no external call).
- [ ] **Fail fast on missing secrets.** Validate every required env var (DATABASE_URL, SESSION_SECRET, TOTP_ENC_KEY, …) at server startup, not on first use.
- [ ] **Secure cookies.** Refuse to start in production when `COOKIE_SECURE=false`.
- [ ] **4-eyes publishing on by default.** The `four_eyes` setting defaults to true.
- [ ] **PDF route.** `/api/laporan/[id]/pdf` must render with a per-user watermark, write `brief.download` to the audit log, require recent re-auth, and stop the headless browser from fetching any host but the app itself.
- [ ] **Citizen pseudonymisation in the pipeline.** Hash citizen social handles with a keyed hash (HMAC, key from env) at ingest. Delete raw citizen-identifying rows within 7 days. Officials, institutions and outlets keep their names.
- [ ] **Retention jobs.** Prune sessions, raw pulls, and old audit exports according to `docs/ops/klasifikasi-data.md`.
- [ ] **TOTP key rotation.** Add a script that re-encrypts `totp_secret` when `TOTP_ENC_KEY` rotates.
- [ ] **Run the E2E suite (`e2e/`, 73 specs) against a server on the test DB.** Start a second server on port 3901 with `DATABASE_URL` set to the `TEST_DATABASE_URL` value. Run the suite with `E2E_BASE_URL=http://127.0.0.1:3901 npx playwright test` from `e2e/`. Adjust the TODO selectors in `e2e/selectors.ts` to the real labels. Never seed e2e users into bakom_dev (the append-only audit log keeps them forever). All specs must pass, apart from any skip whose cause is documented.

## Deploy prerequisites (from `deploy/README.md`)

- [ ] `web/next.config.ts`: set `output: "standalone"`. The web image build fails without it.
- [ ] Add a public `web/src/app/api/health/route.ts` (GET → `select 1` → 200/503) and put `/api/health` in `PUBLIC_PATHS` in `src/proxy.ts`. Right now it returns 401 and the container healthcheck fails.
- [ ] PDF route (`deploy/docker/pdf.Dockerfile` runs a separate Chromium renderer):
  - When `PDF_BROWSER_WS_ENDPOINT` is set, use `chromium.connect(PDF_BROWSER_WS_ENDPOINT)`; otherwise use `launch({channel:"chrome"})`.
  - Load `${PDF_RENDER_BASE_URL}/laporan/<id>/print`.
  - Authenticate the print request with a short-lived HMAC token (brief id + version + expiry ≤60s) sent via `extraHTTPHeaders`, accepted by both `proxy.ts` and the print page. The renderer talks plain http, so it never sends the `__Host-` session cookie.
  - Pin `playwright-core` to exactly `1.64.1`, the same version as `PLAYWRIGHT_VERSION` in `pdf.Dockerfile` (CI checks this).
- [ ] `web/package.json`: add a `test:e2e` script that runs the `e2e/` suite.
- [ ] Pipeline:
  - Add a `bakom-pipeline serve` subcommand: Prefect 3 `serve()` with cron schedules in Asia/Jakarta, reading `DATABASE_URL`, `PREFECT_API_URL` and `PREFECT_API_AUTH_STRING`.
  - Add `prefect>=3.9,<4`.
  - Add a hash-pinned `pipeline/requirements.lock`.
  - Add any source API keys to the `pipeline` service in compose and to `.env.prod.example`.
- [ ] In production the app connects as `bakom_app` (DML only; `deploy/postgres/init/10-roles.sh`). Migrations run as `bakom_owner`. Make sure no app code path needs DDL or TRUNCATE. This covers the DB-role half of the audit-log tamper-resistance item above.

## Requested by the user (product)

- [ ] **Avatars for officials and institutions.** Data and assets come from `docs/avatars.md`, `data/seed/avatars.json`, `web/public/avatars/**` and `db/migrations/010_avatars.sql`, all produced by the avatar agent.
  - Apply the migration. Extend `seed.ts` to load `avatars.json` into `officials.avatar_path/avatar_credit` and `institutions.logo_path/logo_credit`.
  - Add a `ui/Avatar` component that uses `next/image`. It is round for people and rounded-square for institutions. Fallback order: photo → institution logo → initials monogram on a neutral surface. Sizes 28/40/64. Alt text is the person's or institution's name.
  - Show it in: the statement register (Penutur column), the statement drawer header (64px, credit line "Foto: …, Wikimedia Commons" in small muted text), the Pejabat and Instansi tables, `/tokoh/[slug]`, and anywhere else an official or institution is named in a list.
  - Avatar notes: logos are padded on white, so render them on a light chip in dark mode too. Wide wordmark logos (BI, Pertamina, OJK, Danantara, Ombudsman) look small at 28px, so use 40px where there's room. For Bakom itself, use the client's official seal `/brand/bakom-seal.png` instead of `avatars/institutions/bakom.webp`. NEA statements fall back to the Singapura logo. The refresh scripts live in `scripts/avatars/` (`build.py`, `recrop.py`, `selection.json`); fix any hardcoded scratchpad paths in them to repo-relative ones.

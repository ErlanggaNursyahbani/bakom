# Bakom COMINT

Production rebuild of the communication-intelligence dashboard of Bakom RI (Badan Komunikasi Pemerintah). Analysts and leadership see each day's edition (issues, the Viral Meter score, officials' statements, media and priority programmes), write briefs with 4-eyes approval, and download them as watermarked PDFs. The UI is in Bahasa Indonesia. There are two roles, `admin` and `user`, and MFA (TOTP) is mandatory for every account.

Local git only. Never push. Read `docs/CONTRACT.md` (schema, helpers, routes, ownership) and `DESIGN.md` (binding design contract) before changing code. `CLAUDE.md` holds the coding standard and the brand rules.

## Architecture

```
            ┌───────────── caddy (TLS, rate limits) ─────────────┐
 browser ──▶│ web: Next.js 16 (App Router, React 19, Tailwind 4) │──▶ Postgres 16
            └───────┬───────────────────────────────▲────────────┘      ▲
                    │ chromium.connect(ws)          │ /laporan/<id>/print│
                    ▼                               │ + 60 s print token │
              pdf-renderer (Playwright Chromium) ───┘                    │
                                                                         │
 pipeline (Python, Prefect 3 `serve`): RSS + GDELT ─▶ label ─▶ score ────┘
                                       retention (daily) ────────────────┘
```

- **web/**: Next.js 16 with `src/proxy.ts` (per-request CSP nonce, auth gate). Auth is built in: argon2id passwords, TOTP MFA, HMAC-hashed server-side sessions, and a hash-chained append-only `audit_log`. Queries go straight to Postgres through `postgres.js`. There is no ORM.
- **pipeline/**: pulls national news (28 RSS feeds and GDELT), labels it (TypeSafe/Jev or a keyword stub), and scores the Viral Meter per issue into the same database. See `pipeline/README.md`.
- **db/migrations/**: plain SQL, forward-only and checksummed. `004_audit_log_hardening.sql` limits the runtime role to SELECT/INSERT on `audit_log` and requires every new row to link to the head of the chain.
- **e2e/**: Playwright suite (73 specs: auth, briefs and PDF, admin, smoke at 375/1440, axe a11y).
- **deploy/**: Docker Compose stack for a single VM in Jakarta (data residency).

## Run locally

Needs Node 22, Python 3.12+, Postgres 16 on `localhost:5432`, and Google Chrome (used for PDF rendering in dev).

```bash
cd web
cp .env.example .env.local          # fill it in; see "Credentials"
npm install
npm run db:migrate && npm run db:seed
npm run dev                         # http://localhost:3000; the first login forces MFA enrolment
```

Production-like run: `npm run build && npm start` (`next start` warns about `output: "standalone"` but works; the image runs `.next/standalone/server.js`, see `deploy/docker/web.Dockerfile`).

## Credentials

All local secrets live in `web/.env.local` (gitignored, never printed or committed). It holds `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`, `TOTP_ENC_KEY`, `BAKOM_ADMIN_EMAIL`, `BAKOM_ADMIN_PASSWORD` and `APP_URL`; the template is `web/.env.example`. The server checks these at startup and exits if one is missing or weak. It also refuses `COOKIE_SECURE=false` in production.

Optional:
- `PDF_BROWSER_WS_ENDPOINT` plus `PDF_RENDER_BASE_URL`: the remote PDF renderer and the internal app URL it prints from.
- `BAKOM_CHROME_PATH`: path to the Chrome used for dev PDF rendering.
- `TYPESAFE_API_KEY` (pipeline): read from the process environment only.
- `CITIZEN_HMAC_KEY` (pipeline): the keyed hash for citizen handles.

Production secrets live in `deploy/compose/.env.prod` on the VM; the template is `.env.prod.example`.

## Scripts (from `web/`)

| Command | What |
|---|---|
| `npm run dev` / `build` / `start` | Next dev server / production build / start |
| `npm run db:migrate` | apply `db/migrations/` to `DATABASE_URL` |
| `npm run db:seed` | first admin from env, plus `data/seed/edition-*` (idempotent) |
| `npm test` | unit tests (vitest, no DB) |
| `npm run test:int` | migrate `TEST_DATABASE_URL`, then integration tests |
| `npm run test:e2e` | Playwright suite in `../e2e` (see below) |
| `npm run typecheck` / `npx eslint` | types / lint |
| `npm run totp:rotate-key` | re-encrypt `users.totp_secret` from `TOTP_ENC_KEY_OLD` to `TOTP_ENC_KEY` |

## Pipeline

```bash
cd pipeline && python3 -m venv .venv && .venv/bin/pip install -e '.[dev]'
.venv/bin/python -m bakom_pipeline run          # ingest -> label -> score (last 24 h)
.venv/bin/python -m bakom_pipeline retention    # prune expired sessions, login attempts > 90 days, old raw files
.venv/bin/python -m bakom_pipeline serve        # Prefect 3: pipeline hourly, retention daily 02:30 WIB
.venv/bin/python -m pytest -q
```

Raw pulls are written to `data/raw/<source>/<WIB date>.jsonl` and kept for 30 days (7 days for citizen sources). Citizen handles are replaced with an HMAC pseudonym before anything is written (`bakom_pipeline/privacy.py`). The image installs from the hash-pinned `pipeline/requirements.lock`.

## E2E

The suite never starts a server. Run the app against the **test** database, never `bakom_dev`, because the append-only audit log keeps e2e users forever:

```bash
cd web && npm run build
DATABASE_URL='<TEST_DATABASE_URL value>' npx next start -p 3901 -H 127.0.0.1
cd ../e2e && npm install && E2E_BASE_URL=http://127.0.0.1:3901 npx playwright test
```

Details are in `e2e/README.md`.

## Deploy and ops

- Deploy runbook (VM, compose stack, DB roles, backups, restore drill, rotation): `deploy/README.md`.
- Ops and compliance (in Bahasa Indonesia): `docs/ops/`. It holds the security checklist, data classification and retention, the DPIA draft, incident response, the daily runbook and open decisions.
- Screenshots of every page at each breakpoint: `docs/screenshots/`.

## Known gaps

`docs/KNOWN-ISSUES.md` is the live list. At the time of writing:
- Brief drafts are visible to their participants and admins; briefs in review are visible to every user. A separate reviewer/approver role is a Bakom decision.
- Four-eyes can still be switched off by an admin (audited), and an admin can create a second account.
- Avatar alt text vs. the adjacent visible name needs a decision (see `docs/KNOWN-ISSUES.md`).
- On a VM created before 2026-10-21 the `bakom_pipeline` DB role must be created by hand before deploying (`deploy/README.md`).
- Disk/volume encryption, TLS between app and DB, and the archive jobs for articles older than 2 years and editions older than 5 years are not built yet.
- Retention periods and the data classification are ALVA proposals until the Walidata Bakom approves them (`docs/ops/keputusan-terbuka.md`).
- No citizen social-media source is connected yet. Pseudonymisation and the 7-day retention are in place for when one is.

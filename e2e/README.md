# Bakom COMINT — E2E suite

Playwright (`@playwright/test`) against a running Bakom web server, using the **system Chrome** (`channel: "chrome"`, no browser download).

## Run

```bash
cd e2e
npm install                      # once; no browser download needed
npx playwright test              # everything
npx playwright test specs/auth   # one area
npx playwright show-report       # HTML report (playwright-report/)
```

The suite does **not** start a server. Start one yourself, **pointed at the test database**:

```bash
# from web/ — a DATABASE_URL in the process env wins over .env.local; use the TEST_DATABASE_URL value
DATABASE_URL='<TEST_DATABASE_URL value>' npx next dev -p 3800 -H 127.0.0.1
```

If the server uses another database (e.g. `bakom_dev`), the setup project notices that the e2e users can't log in
and every authenticated spec is **skipped** with `blocked: server menolak login user e2e …`; only the unauthenticated
specs run.

## Environment

| Var | Default | What |
|---|---|---|
| `E2E_BASE_URL` | `http://127.0.0.1:3800` | server under test |
| `E2E_DATABASE_URL` | `TEST_DATABASE_URL` from `web/.env.local` (the only key read from that file) | database the suite seeds; its name **must end in `_test`** |
| `E2E_SKIP_SEED` | unset | don't load `data/seed/` when the test DB has no edition |

## What setup / teardown do

`global.setup.ts` (project `setup`, every spec depends on it):
1. `web/scripts/migrate.ts --test` and, if the test DB has no edition, `web/scripts/seed.ts --test` (web's own idempotent scripts).
2. Removes leftovers from earlier runs, clears the loopback per-IP login throttle, inserts 5 fresh users
   `e2e-<run>-{admin,editor,reviewer,session,fresh}@bakom.test` (argon2id, same params as the app).
3. Turns `four_eyes` on (versioned like the app does) and remembers the old value.
4. Logs in `admin`, `editor`, `reviewer`, `session` through the real UI, reads the TOTP key shown on `/setup-mfa`,
   enrolls with an `otplib` code and saves each session to `.auth/<role>.json`. `fresh` stays un-enrolled for the MFA spec.
   Run state (passwords, TOTP secrets) lives in `.auth/run.json` (gitignored, mode 600, test users only).

`global.teardown.ts`: deletes the run's sessions and briefs, deletes e2e users (or deactivates them when the
append-only audit log references them), restores `four_eyes`.

TOTP codes come from `lib/auth.ts#freshTotp`, which reads `users.totp_last_step` so repeated logins never replay a
code (the server rejects reused steps).

## Specs

| File | Covers |
|---|---|
| `specs/auth.spec.ts` | unauthenticated → `/login?next=…`, API 401, wrong password, MFA enrollment + verification required, cookie `httpOnly`/`SameSite=Lax` (+`Secure`/`__Host-` on https), logout revokes server-side (old cookie replay fails), role `user` gets 404 on `/admin/*` |
| `specs/brief.spec.ts` | user A creates a draft from the edition → edits a section → submits; A can't approve own draft (4-eyes); user B approves → published is read-only; PDF is `application/pdf` and audited `brief.download` |
| `specs/admin.spec.ts` | create user, deactivate user, can't deactivate self, can't demote the last active admin, audit log shows `user.create`/`user.deactivate`, chain verifies |
| `specs/smoke.spec.ts` | every route at 375 and 1440: HTTP < 400, an `h1`, no console errors / uncaught exceptions, no horizontal overflow |
| `specs/a11y.spec.ts` | axe (WCAG 2.0/2.1 A+AA) on `/login` + main routes; fails on serious/critical |

State is asserted in the database as well as the UI (status, audit rows), so a spec can't pass on a toast alone.

## Pages still being built

Specs that open a page still rendering the foundation placeholder (`Halaman sedang dibangun`) skip themselves
as `pending: <route> belum dibangun`. Smoke tests still run on placeholders and tag them with a `placeholder` annotation.

## Selectors

All labels live in `selectors.ts`. Entries marked **CONFIRMED** come from code that exists; **TODO** entries are
guesses for pages still being built (`/laporan*`, `/admin/*`). When a page lands, fix its labels there, not in the specs.

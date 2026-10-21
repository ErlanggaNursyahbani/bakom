# Bakom COMINT: production deploy runbook

Production runs on **one VM in Jakarta**. Permenkomdigi 5/2025 requires the data to stay in Indonesia, so use AWS `ap-southeast-3`, GCP `asia-southeast2`, a local provider, or the government data centre (PDN). Everything ships as containers through Docker Compose, so moving to another provider or the PDN means copying the volumes and the env file. Production does not use Vercel, Supabase, Clerk or Prefect Cloud.

There is no git remote and no registry. Images are built on the VM from a git bundle, and CI (`.github/workflows/ci.yml`) never deploys.

## What runs

| Service | Image | Networks | Notes |
|---|---|---|---|
| `caddy` | `docker/caddy.Dockerfile` (Caddy + caddy-ratelimit) | public, app | Only service with published ports (80, 443 tcp/udp). TLS via ACME, HSTS, security headers, rate limits. It never sets CSP: the app's per-request nonce CSP passes through untouched. |
| `web` | `docker/web.Dockerfile` (Next standalone on distroless, uid 65532) | app, backend, pdf | Read-only root fs. No internet egress. |
| `pdf-renderer` | `docker/pdf.Dockerfile` (Playwright Chromium server) | pdf | Prints `http://web:3000/laporan/<id>/print`. Its network is internal, so it can reach `web` and nothing else. |
| `postgres` | `postgres:16.15-alpine`, uid 70 | backend | No published port. Roles are created by `postgres/init/10-roles.sh`. |
| `prefect-server` | `prefecthq/prefect:3.9.0-python3.14` | app, backend | Self-hosted Prefect 3 (metadata in DB `prefect`). UI on `ADMIN_DOMAIN` only, behind the IP allowlist and basic auth. |
| `pipeline` | `docker/pipeline.Dockerfile` (uid 10001) | public, backend | `bakom-pipeline serve`, a Prefect runner that executes the scheduled flows. Needs egress to its sources. |
| `backup` | `docker/backup.Dockerfile` | public, backend | Daily `pg_dump`, encrypted with age, uploaded to an S3-compatible bucket. Turns unhealthy if the last run failed. |
| `migrate` (profile `ops`) | `web.Dockerfile` target `migrate` | backend | One-off `db:migrate` / `db:seed` as the schema owner. |

`app`, `backend` and `pdf` are `internal: true`, which means no egress. Containers drop all capabilities and set `no-new-privileges`, and every image runs as a non-root user.

**Database roles** (least privilege):
- `bakom_owner` owns the schema and is used only by `migrate`.
- `bakom_app` is the web runtime role and has DML only. Only the table owner can `DISABLE TRIGGER`, so this role cannot switch off the append-only `audit_log` triggers.
- `bakom_pipeline` is the pipeline runtime role. Migration `012_pipeline_role.sql` gives it DML only on the tables it fills (`articles`, `series`, `series_meta`, `editions`, `issue_snapshots`, `pipeline_runs`, `source_status`), read access to `issues` and `settings`, and only the columns retention needs to delete expired `sessions` and old `login_attempts`. It cannot read or change `users`, briefs or `audit_log`, so a compromised pipeline (it parses untrusted internet input) cannot reset an admin's password. A new table the pipeline needs must be granted to it in its migration.
- **Existing VM** (volume created before this role existed): create the role once as the superuser (`CREATE ROLE bakom_pipeline LOGIN PASSWORD '…'; GRANT CONNECT ON DATABASE bakom TO bakom_pipeline;`), then run `migrate` (012 grants only when the role exists, so re-run it with `npm run db:migrate` after a `delete from schema_migrations where name = '012_pipeline_role.sql'` if it ran before the role was created), add `BAKOM_PIPELINE_DB_PASSWORD` to `.env.prod` and recreate `pipeline`.
- `bakom_backup` has `pg_read_all_data` and is used only for dumps.
- `prefect` is used by the Prefect server.

### Why PDF rendering is a separate image

We chose to run Chromium in its own `pdf-renderer` container instead of inside the web image:
- **Smaller attack surface for the app.** Playwright runs Chromium without its sandbox inside containers. Here Chromium sits in its own non-root, read-only, capability-free container on a network that can only reach `web`. A renderer compromise does not land in the process that holds `SESSION_SECRET` and `TOTP_ENC_KEY` and talks to Postgres.
- **Image size and patch cadence.** The web image stays distroless at about 150 MB, without about 400 MB of browser and system libraries. Chromium CVEs are patched by rebuilding one image.
- **Resource isolation.** Chromium memory spikes hit the renderer's own 1 GB limit, not the web server.

The cost is one more container, and the web app has to connect to the renderer instead of launching a browser (see "Required in web/" below). The Playwright version in `pdf.Dockerfile` must equal `playwright-core` in `web/package-lock.json`, and CI enforces this.

## Done in web/ and pipeline/ for this deploy

These prerequisites are in place (tracked in `docs/KNOWN-ISSUES.md`):
1. `web/next.config.ts` sets `output: "standalone"`.
2. `GET /api/health` (public, `select 1` → 200/503) for the container healthcheck.
3. PDF: with `PDF_BROWSER_WS_ENDPOINT` set, the web app uses `chromium.connect()` to the renderer and loads `${PDF_RENDER_BASE_URL}/laporan/<id>/print`, authenticated by a ≤60 s HMAC print token (brief id + version + download) in the `x-bakom-print-token` header. `src/proxy.ts` and the print page both verify it; no session cookie crosses the plain-http hop. Without the variable (dev) it launches the local Chrome.
4. `web/package.json` has `test:e2e`; the CI e2e job installs `e2e/` and runs it.
5. Pipeline: `bakom-pipeline serve` (Prefect 3 `serve()`: pipeline hourly at :05, retention daily 02:30, Asia/Jakarta), `prefect>=3.9,<4`, and a hash-pinned `pipeline/requirements.lock`. Raw pulls live on the `pipeline_raw` volume (`BAKOM_RAW_DIR`).
6. Migration `004_audit_log_hardening.sql` leaves `bakom_app` with SELECT/INSERT only on `audit_log`; the app needs no DDL or TRUNCATE.

## 1. Provision the VM (Jakarta)

- **Size.** 4 vCPU, 8 GB RAM, 100 GB SSD with provider-side disk encryption. Ubuntu 24.04 LTS, x86_64.
- **Firewall.**
  - 80/tcp and 443/tcp+udp are open to the world.
  - 22/tcp is open only from the VPN or office CIDRs.
  - Nothing else is open, so Postgres and Prefect are never published.
- **Hardening.**
  - SSH keys only; `PermitRootLogin no`.
  - `unattended-upgrades`; NTP on.
  - Docker Engine and the compose plugin installed from Docker's apt repo.
  - Membership of the `docker` group is equivalent to root, so limit it to the ops team.
- **Admin access.** A VPN such as WireGuard on the VM or the office VPN. Put its CIDR in `ADMIN_ALLOWLIST`.
- **Object storage**, in Indonesia: AWS S3 `ap-southeast-3` or a local S3-compatible provider that supports Object Lock.

  | Bucket | Settings |
  |---|---|
  | `…-bakom-backups` | Versioning **on**, Object Lock **compliance**, default retention **35 days**, lifecycle expiry after 40 days (noncurrent versions too). |
  | `…-bakom-archive` | For published brief PDFs and audit exports, once the app writes them. Versioning and Object Lock on, with retention per Bakom's records policy. |

  Keys:
  - VM key: `s3:PutObject` on `…-bakom-backups/postgres/*` **only**. It goes in `.env.prod` and cannot read or delete anything.
  - Ops read key: `s3:GetObject` and `s3:ListBucket`. Kept offline and used only for restores.
- **age keypair**, created offline:
  ```
  age-keygen -o bakom-backup.key
  ```
  Put the `age1…` public key in `BACKUP_AGE_RECIPIENT`. Store the private key offline with two custodians (for example in a sealed envelope and a password manager). It never goes on the VM.

## 2. DNS and TLS

- Create A (and AAAA) records for `APP_DOMAIN` (for example `comint.bakom.go.id`) and `ADMIN_DOMAIN` (for example `ops.comint.bakom.go.id`), both pointing at the VM. Bakom IT manages the `bakom.go.id` zone.
- Add a CAA record for the issuing CA, for example `0 issue "letsencrypt.org"`.
- Caddy obtains and renews certificates automatically. They persist in the `caddy_data` volume.
- If policy mandates a specific CA (such as a BSrE/PSrE certificate), mount the cert and key read-only into `caddy` and add `tls /certs/fullchain.pem /certs/privkey.pem` to both site blocks.
- After go-live, check the site with an SSL Labs-style scan. Only submit to the HSTS preload list once every `*.bakom.go.id` host is HTTPS-only.

## 3. First deploy

All commands run on the VM from `/opt/bakom`:

```bash
alias dc='docker compose --env-file deploy/compose/.env.prod -f deploy/compose/docker-compose.prod.yml'
```

1. **Ship the code.** There is no remote, so on the dev machine run:
   ```bash
   git bundle create bakom.bundle main
   scp bakom.bundle vm:/tmp/
   ```
   Then on the VM:
   ```bash
   git clone /tmp/bakom.bundle /opt/bakom
   ```
   For later deploys, run `git -C /opt/bakom pull /tmp/bakom.bundle main` instead of cloning.
2. **Create the env file:**
   ```bash
   install -m 600 deploy/compose/.env.prod.example deploy/compose/.env.prod
   ```
   Fill every value:
   - DB passwords: `openssl rand -hex 32`
   - `SESSION_SECRET`: `openssl rand -base64 48`
   - `TOTP_ENC_KEY`: `openssl rand -base64 32`
   - `IMAGE_TAG`: `git rev-parse --short HEAD`

   Keep an encrypted copy of `.env.prod` offline. Losing `TOTP_ENC_KEY` means every user has to re-enrol MFA.
3. **Build:**
   ```bash
   dc --profile ops build
   ```
4. **Start the database:**
   ```bash
   dc up -d postgres
   ```
   On the empty volume, the init script creates the roles and the `bakom` and `prefect` databases.
5. **Migrate:**
   ```bash
   dc run --rm migrate
   ```
   This runs `npm run db:migrate` as `bakom_owner`.
6. **Seed the first admin.** The password is typed and never stored:
   ```bash
   read -rs BAKOM_ADMIN_PASSWORD && export BAKOM_ADMIN_PASSWORD
   dc run --rm -e BAKOM_ADMIN_PASSWORD migrate npm run db:seed
   unset BAKOM_ADMIN_PASSWORD
   ```
   The seed is idempotent. It also loads `data/seed/edition-*`.
7. **Start everything:**
   ```bash
   dc up -d
   dc ps
   ```
   All services should show `healthy` or `running`.
8. **MFA.** Log in at `https://APP_DOMAIN` as the seed admin. The first login forces TOTP enrolment. Then create named user accounts in `/admin/pengguna`. Each user enrols MFA at their first login. Don't share the seed admin account.
9. **Smoke check:**
   - `curl -I https://APP_DOMAIN/login` returns `content-security-policy` with a nonce and `strict-transport-security`.
   - `/admin/kesehatan` shows the audit chain as OK.
   - The Prefect UI loads from the VPN and is refused from outside.
   - `dc run --rm backup backup.sh once` succeeds.

## 4. Routine deploy

```bash
git -C /opt/bakom pull /tmp/bakom.bundle main
dc run --rm backup backup.sh once                 # pre-deploy backup; note the printed key
sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$(git rev-parse --short HEAD)/" deploy/compose/.env.prod
dc --profile ops build
dc run --rm migrate                               # forward-only migrations
dc up -d                                          # recreates only the changed services
dc ps && curl -fsS https://$APP_DOMAIN/api/health
```

Write down the previous `IMAGE_TAG` before changing it: it is the rollback target. Old images stay on the VM until you prune them, so keep at least the last 3 tags. Prune old ones with `docker image prune --filter "until=720h"`.

## 5. Rollback

- **Code:** set `IMAGE_TAG` back to the previous tag in `.env.prod`, then run `dc up -d`. This works only if the old images are still present; if they were pruned, check out the old commit and rebuild.
- **Schema:** migrations are forward-only (`schema_migrations` is checksummed). Write every migration as expand/contract, so the previous release still runs on the new schema; a code rollback then needs no DB change. If a migration itself has to be undone:
  1. Stop `web` and `pipeline`.
  2. Restore the pre-deploy backup into a new database (see §6).
  3. Swap the databases:
     ```sql
     ALTER DATABASE bakom RENAME TO bakom_failed;
     ALTER DATABASE bakom_restored RENAME TO bakom;
     ```
  4. Start the stack again.

  Writes made after that backup are lost, so only Bakom's system owner can approve this.

## 6. Backups and restore drill

- **Schedule.** Daily at `BACKUP_AT` (WIB), plus a manual run before every deploy. The dump is checked with `pg_restore --list` before it is encrypted and uploaded. Keys look like `postgres/bakom/YYYY/MM/bakom-<UTC>.dump.age`.
- **Retention.** The bucket enforces it (Object Lock and lifecycle). The VM's key cannot delete backups, so a compromised host can't destroy them.
- **Audit chain head.** Each run also uploads `postgres/bakom/audit-head/YYYY/MM/audit-head-<UTC>.json` (newest `audit_log` id, ts and hash) to the same Object-Locked bucket. To check for tampering, take any exported head and run `select hash from audit_log where id = <id>`: it must match, and `/admin/kesehatan` must show the chain intact.
- **Monitoring.** `dc ps backup` shows `unhealthy` after a failed run. The logs say `backup: ok …` or `backup: FAILED`.
- **Not backed up:**
  - The `prefect` database, because flow schedules are re-registered when `pipeline` starts. Add a second dump if run history must be kept.
  - `caddy_data`, because certificates are re-issued automatically.
- **Monthly restore drill** (and after any change to backup or the schema). Run it from the VM with the offline read key and age identity:
  ```bash
  dc run --rm \
    -e PGUSER=postgres -e PGPASSWORD="$POSTGRES_SUPERUSER_PASSWORD" -e PGDATABASE=postgres \
    -e AWS_ACCESS_KEY_ID=<read key> -e AWS_SECRET_ACCESS_KEY=<read secret> \
    -v /secure/bakom-backup.key:/run/age.key:ro \
    backup restore.sh postgres/bakom/2026/10/bakom-<stamp>.dump.age bakom_restore_drill
  ```
  The output shows row counts and `audit_chain_breaks`, which must be 0. Record the date, backup key, counts and duration in the ops log, then drop the drill database:
  ```bash
  dc exec postgres psql -U postgres -c 'DROP DATABASE bakom_restore_drill'
  ```
  Shred the age key copy from the VM afterwards.

## 7. Admin plane

- **Prefect UI** is at `https://ADMIN_DOMAIN`. It answers only to clients from `ADMIN_ALLOWLIST` (the VPN) and is protected by `PREFECT_AUTH_STRING` basic auth.
- **Postgres** is reachable only through SSH:
  ```bash
  dc exec postgres psql -U postgres bakom
  ```
  It has no port and no tunnel by default. For a GUI, use an SSH tunnel to a temporary `socat`; never publish 5432.
- **Logs:** `dc logs -f <service>`. Docker keeps up to 5 × 20 MB per container. OpenTelemetry → Grafana/Loki is optional later: add an `otel-collector` and `loki` service on an internal network and forward with the Docker Loki driver. It must stay in-country like everything else.

## 8. Secrets and rotation

- **Where secrets live.** All secrets are in `deploy/compose/.env.prod` (mode 600, gitignored), interpolated per service. Each container sees only its own secrets. Anyone in the `docker` group can still read them with `docker inspect`.
- **When the VM moves to a secret manager** (cloud KMS/Secrets Manager, or Vault at the PDN), render `.env.prod` from it at deploy time. The compose file does not change.
- **`SESSION_SECRET`.** Rotating it logs everyone out, which is safe.
- **`TOTP_ENC_KEY`.** Rotate with the re-encryption script so nobody has to re-enrol MFA: stop `web`, then
  ```bash
  dc run --rm -e TOTP_ENC_KEY_OLD=<current> -e TOTP_ENC_KEY=<new> migrate npm run totp:rotate-key
  ```
  put the new key in `.env.prod`, and start `web` again. The script works in one transaction, is safe to re-run, and writes `system.totp_key_rotated` to the audit log.
- **`CITIZEN_HMAC_KEY`.** Rotating it changes every citizen pseudonym (old and new raw files no longer link up). Raw citizen files only live 7 days, so rotate right after a retention run if you must.
- **DB passwords.** Run `ALTER ROLE … PASSWORD …` as `postgres`, update `.env.prod`, then run `dc up -d`.
- **Future IdP.** Keycloak will replace the built-in login later. It will be one more internal service, with the app acting as an OIDC client. Nothing here needs to change until then.

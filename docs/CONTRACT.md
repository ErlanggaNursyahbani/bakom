# Bakom COMINT — Shared Contract

Every agent reads this before writing code. Design rules live in `/DESIGN.md`. If you need something this contract doesn't give you, **don't change shared files** — list it in your final report.

## 1. Stack & conventions

- **web/** Next.js **16.4** (App Router, Turbopack, React 19.3, TypeScript strict, Tailwind v4). `package.json` has `"type": "module"`.
  - This Next has breaking changes vs. older docs: middleware is **`src/proxy.ts`**, `params`/`searchParams`/`cookies()`/`headers()` are **async**. Bundled docs: `web/node_modules/next/dist/docs/`.
  - `cacheComponents` is **off** on purpose: every page is per-user and uses a per-request CSP nonce, so everything renders dynamically. Don't add `"use cache"`.
- **pipeline/** Python (own venv `pipeline/.venv`). Writes to the same Postgres tables.
- **db/migrations/NNN_name.sql** plain SQL, applied in filename order by `npm run db:migrate` (tracked in `schema_migrations` with a checksum — never edit an applied file, add `002_…`). `001_init.sql` + `002_seed_fields.sql` are the full product schema.
- Language: all UI copy Bahasa Indonesia. Numbers id-ID (`91,9` · `18.460`). Time zone Asia/Jakarta (WIB) for display; **DB timestamps are UTC `timestamptz`**; edition dates are WIB calendar days (`date`).
- Privacy: never store/display private citizens' names or handles (officials, institutions, outlets are fine). Never fabricate quotes, survey numbers or statistics — show "Belum ada data".

### Commands (run from `web/`)

| Command | What |
|---|---|
| `npm run db:migrate` | apply migrations to `DATABASE_URL` (bakom_dev) |
| `npm run db:seed` | create first admin from env + load `data/seed/edition-*/` (idempotent; `-- --only=YYYY-MM-DD` loads one folder, `-- --test` targets bakom_test) |
| `npm test` | unit tests (vitest, no DB) |
| `npm run test:int` | migrate + integration tests against `TEST_DATABASE_URL` (bakom_test) |
| `npm run typecheck` | `next typegen && tsc --noEmit` (plain `npx tsc --noEmit -p web` works too once `.next/types` exists) |
| `npx eslint .` | lint |

Secrets: `web/.env.local` (gitignored): `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`, `TOTP_ENC_KEY`, `BAKOM_ADMIN_EMAIL`, `BAKOM_ADMIN_PASSWORD`, `APP_URL`. Template: `web/.env.example`. The first admin is `admin@bakom.test`; its password is only in `.env.local`. The first login forces MFA enrollment.

## 2. Folder ownership

| Path | Owner |
|---|---|
| `web/src/lib/{db,db-core,env,format,viral,audit,audit-core,settings,edition,nav,theme,cn,page}.ts`, `web/src/lib/auth/**`, `web/src/proxy.ts`, `web/next.config.ts`, `web/src/app/layout.tsx`, `web/src/app/globals.css`, `web/src/app/(auth)/**`, `web/src/app/(app)/layout.tsx`, `web/src/components/ui/**`, `web/src/components/shell/**`, `web/src/components/auth/**`, `web/scripts/**`, `web/vitest*.ts`, `db/migrations/001_init.sql`, `DESIGN.md`, this file | **foundation** (frozen; request changes in your report) |
| `web/src/app/(app)/page.tsx`, `web/src/app/(app)/isu/**`, `web/src/components/overview/**`, `web/src/components/issues/**`, `web/src/lib/queries/{overview,issues}.ts` | **overview-issues** |
| `web/src/app/(app)/{tokoh,media,program}/**`, `web/src/components/{people,media,programs}/**`, `web/src/lib/queries/{people,media,programs}.ts` | **people-media-programs** |
| `web/src/app/(app)/laporan/**`, `web/src/app/(print)/**`, `web/src/app/api/laporan/**`, `web/src/components/reports/**`, `web/src/lib/queries/reports.ts`, `web/src/lib/reports/**` | **reports** |
| `web/src/app/(app)/admin/**`, `web/src/app/(app)/profil/**`, `web/src/components/admin/**`, `web/src/lib/queries/admin.ts`, `web/src/lib/admin/**` | **admin-system** |
| `pipeline/**` | **pipeline** |
| `data/seed/**` | **seed** |
| `web/src/app/api/search/route.ts` | foundation (others: request new result types in your report) |

Tests live next to the owner's code (`web/src/**/x.test.ts`) or in `web/test/<owner>/` (unit) and `web/test/int/<owner>.int.test.ts` (DB).

## 3. Routes

| Route | Answers | Owner |
|---|---|---|
| `/` Command Overview | Apa yang harus saya tahu pagi ini? | overview-issues |
| `/presiden` President Watch | Bagaimana Presiden dan Wapres diberitakan? | (revamp) |
| `/isu`, `/isu/[key]` | Isu mana yang paling viral dan kenapa berubah? | overview-issues |
| `/kl`, `/kl/[slug]` (was `/tokoh`, 308-redirected) | Siapa bicara apa, dan apakah sejalan? | people-media-programs |
| `/media` | Media mana yang membentuk narasi? | people-media-programs |
| `/program`, `/program/[key]` | Bagaimana persepsi program prioritas? | people-media-programs |
| `/laporan`, `/laporan/[id]` | Brief draft → review → published | reports |
| `/laporan/[id]/print` (route group `(print)`, no shell) | A4 print view | reports |
| `/api/laporan/[id]/pdf` | watermarked PDF (playwright-core) | reports |
| `/api/laporan/[id]/html` | self-contained HTML download; same rules as the PDF (`unduh_pdf`, Viewer: published only), audited `brief.download` meta.format `html` | reports |
| `/org` Organisasi Deputi I | Siapa mengerjakan aksi apa, sampai kapan? Tugaskan needs `tugaskan_aksi`, status needs `ubah_status_aksi`; audited `org.assign` / `org.status` | org |
| `/api/isu/profil?q=&format=html\|pdf` | actor profile download; needs `profiling_aktor` (403), 400 bad input, 404 unknown actor; audited `actor.profile_download` / `actor.profile_download_failed` (the page audits `actor.profile`) | overview-issues |
| `/api/shell?d=` | shell status, ticker and module signals for a date (401/400/404) | foundation |
| `/admin/pengguna`, `/admin/log`, `/admin/kesehatan`, `/admin/pengaturan` | Sistem (Super Admin + Admin; each page calls `requireCapability()`; Pengaturan is read-only for Admin) | admin-system |
| `/panduan` Knowledge Management | Level eskalasi, cara hitung Viral Meter, glosarium | (revamp) |
| `/profil` | account, password, MFA | admin-system |
| `/login`, `/login/mfa`, `/setup-mfa` | auth | foundation |
| `/api/search?q=` | command palette | foundation |

Every route already has a placeholder `page.tsx` — replace its body, keep the file path. URL state: the selected edition is `?d=YYYY-MM-DD` (top-bar picker; the sidebar keeps it across menus). Filters, tabs, sort and selected item also go in the URL.

## 4. Database (summary of `db/migrations/001_init.sql` + `002_seed_fields.sql`)

Enum-like columns are lowercase text with CHECKs:
`tier` grey|gold|red · `level` waspada|siaga|krisis · `alignment` sejalan|perlu_diselaraskan|menekan|netral · `sentiment` positif|netral|negatif · `kind` issue|program|challenge · `priority` P1|P2|P3 · brief `status` draft|in_review|published · brief `kind` daily|media_summary|topic|statement_map · pipeline `status` ok|failed|running. `provenance jsonb` = `{"pdf": "...", "page": N}` (show it in layer 3).

| Table | Key | Notes |
|---|---|---|
| `users` | `id uuid` | `email citext unique`, `name`, `role` super_admin\|admin\|analyst\|operator\|viewer (018), `password_hash` (argon2id), `totp_secret` (AES-GCM ciphertext), `totp_last_step`, `mfa_enabled`, `active`, `created_at`, `updated_at`, `last_login_at`, `password_changed_at` |
| `sessions` | `token_hash` | HMAC of cookie token; `user_id`, `mfa_verified`, `remember`, `created_at`, `last_seen_at`, `expires_at`, `ip`, `user_agent` |
| `login_attempts` | `id` | throttling (`key` = `email:…` / `ip:…` / `mfa:<userId>`) |
| `audit_log` | `id bigserial` | `ts, actor_id, action, target_type, target_id, meta jsonb, ip, prev_hash, hash` — **append-only** (UPDATE/DELETE/TRUNCATE raise) |
| `settings` / `settings_history` | `key` / `(key, version)` | `viral_meter`, `four_eyes` (see §6) |
| `editions` | `date` | `as_of, "window", headline, summary, cover_sentence, status_level, status_note, findings jsonb [{title, body}]` |
| `issues` | `key` | `name, short_name, kind, responsible_kl text[], active` |
| `issue_snapshots` | `(edition_date, issue_key)` | `vm, vm_prev, tier, level, kontra_pct, pro_pct, online_share, social_share, trigger, summary, analysis/dos/donts jsonb (string arrays), rank` |
| `recommendations` | `id` | `edition_date, issue_key?, priority, timing, action, actors text[], kpi, sort_order` (printed order within its block), `product` (daily\|media_summary\|topic\|statement_map), `kind` (arahan_ringkas\|arahan_isu\|usulan_agenda\|rekomendasi_klaster…), `priority_label, goal, channel, risk, cluster_key`. Seed priority: label Tinggi/Sedang/Rendah → P1/P2/P3, else `arahan_ringkas` → P1, other blocks → P2. "Arahan P1" on Hari Ini = `product='daily' and kind='arahan_ringkas'` |
| `institutions` | `abbr` | `name, type` |
| `officials` | `slug` | `name, position, institution_abbr, "group"` |
| `statements` | `id`, unique `(edition_date, no)` | `date, official_slug?, speaker_name, speaker_position (as printed — use when no slug), institution_abbr, cluster, subtopic, summary, alignment, is_new, is_trigger, period_tag, response_net, response_label, outlets text[], url, urls text[]` |
| `official_sentiment` | `id`, unique nulls-not-distinct `(edition_date, scope, official_slug, institution_abbr)` | `scope` (umum\|mbg\|karhutla…), subject = official **or** institution **or** neither (government overall), `net_news, net_comments, net_comments_like_weighted, n, note` |
| `media_outlets` | `name` | `type` |
| `outlet_stats` | `(edition_date, scope, outlet)` | `articles, score, volume_rank, note` — same outlet appears once per scope |
| `clusters` | `(edition_date, key)` | `scope, issue_key, "window", name, share_pct, score, positive_narrative, critical_narrative` (MBG sub-clusters: key prefix `mbg-`) |
| `articles` | `id`, unique `url`, unique `(source, raw_id)` | `title, outlet, published_at, snippet, lang, is_key, bullets jsonb, category, sentiment, stance (−1..1), stance_conf, topic_key, issue_key, cluster_key, source ('seed' \| 'pipeline:<x>' \| 'manual'), raw_id` |
| `programs` | `key` | `name, issue_key` |
| `kl_topic_edges` | `(edition_date, scope, source_abbr, target_kind, target)` | K/L network of a curated edition (020): `source_abbr` → institutions; `target_kind` topik (`target` = topic label, `weight` = share %) \| instansi (`target` = institutions.abbr, `weight` = articles naming both); `is_new`. First source: 19 Okt pack (scope karhutla) |
| `program_snapshots` | `(edition_date, program_key)` | `social_pro, social_kontra, social_note, news_verdict, news_sentiment jsonb {positive_pct, neutral_pct, negative_pct, score, window}, subtopics jsonb, top_comment_paraphrase, vm, level` |
| `series` | `(series_key, ts)` | `value`. Seed keys: `ms-score-narasi-harian`, `mbg-score-narasi-harian`, `mbg-score-narasi-mingguan-30h`, `mbg-volume-medsos-harian`, `karhutla-porsi-judul:<topik>`, `vm-kl-karhutla:<k-l>` (see `data/seed/edition-2026-10-20/README.md`). New pipeline keys: `'<domain>:<id>:<metric>'`, e.g. `issue:mbg:vm` |
| `series_meta` | `series_key` | `label, unit, note, provenance` |
| `briefs` | `id uuid`, unique `(edition_date, kind, title)` | `classification` (printed marking, show on print/PDF), `topic_key, as_of, status, current_version, published_version, created_by, submitted_by/at, approved_by/at, published_at` |
| `brief_versions` | `(brief_id, version)` | `content jsonb {sections:[{key, heading, body_md}]}, author_id, created_at, change_note` |
| `brief_approvals` | `id` | approval chain: `brief_id, version, actor_id, decision submit\|approve\|reject\|request_changes\|publish, comment, created_at` |
| `pipeline_runs` | `id` | `flow, started_at, finished_at, status, rows_in, rows_out, error, meta` |
| `source_status` | `source` | `last_ok_at, last_error_at, last_error, items_24h, updated_at` |

Extensions: `pg_trgm` (trigram indexes on issue/official/article names) and `citext`.

## 5. Querying

```ts
import { sql } from "@/lib/db"; // server-only; porsager `postgres` pool

// Columns come back camelCased; numeric/bigint -> number; date -> 'YYYY-MM-DD'; timestamptz -> Date.
// JSON values are NOT transformed (keys stay as stored, e.g. body_md).
const rows = await sql<{ issueKey: string; vm: number | null; level: Level | null }[]>`
  select s.issue_key, s.vm, s.level
  from issue_snapshots s
  where s.edition_date = ${date}
  order by s.rank nulls last`;

// Insert/update helpers take camelCase keys:
await sql`insert into brief_approvals ${sql({ briefId, version, actorId, decision: "approve" })}`;

// Arrays / json
await sql`select * from articles where issue_key = any(${keys})`;
await sql`update briefs set provenance = ${sql.json(obj)} where id = ${id}`;

// Transactions
await sql.begin(async (tx) => { await tx`...`; await tx`...`; });
```

- Always parameterize (the tagged template does). `sql.unsafe` is for migrations only.
- Resolve the edition: `const date = await resolveEditionDate((await searchParams).d)` from `@/lib/edition` → the `?d=` date if it exists, else the latest edition, else `null` (render `<EmptyState>`). `listEditions()` lists them.
- Put your queries in `web/src/lib/queries/<area>.ts` (`import "server-only"` at the top).
- Page props: `import type { SearchParams, Params } from "@/lib/page"` → `{ params: Params<"key">; searchParams: SearchParams }`; `first(v)` returns the first value of a param.

## 6. Auth, roles, audit, settings

```ts
import { requireUser, requireCapability, can, getApiUser, getSession } from "@/lib/auth";
```

| Helper | Use in | Behaviour |
|---|---|---|
| `requireUser()` | every page, **every server action**, every layout that reads data | returns `SessionUser {id, email, name, role, mfaEnabled, active, mustChangePassword}`; redirects to `/login`, `/setup-mfa`, `/login/mfa`, or `/profil?wajib=sandi` for a temporary password (only /profil passes `{ allowTemporaryPassword: true }`) |
| `requireCapability(cap)` | pages + server actions that need more than reading | `requireUser()` + `notFound()` when the user's tier lacks `cap` |
| `can(user, cap)` | UI: hide or disable controls (pure, also client-safe from `@/lib/auth/capabilities`) | `true` when the tier has the capability (a limited grant counts; its limit has its own rule) |
| `getApiUser({ capability? })` | route handlers (`app/api/**`) | user or `null` (default capability `lihat_modul`) → respond 401/403/404 yourself |
| `getSession()` | rarely | raw session incl. pre-MFA state (memoized per request) |

The proxy only checks that a session cookie exists (optimistic). **Server actions are public endpoints**: each one must call `requireUser()`/`requireCapability()` itself and validate input with zod.

**Roles (5 tiers, migration 018):** `super_admin`, `admin`, `analyst`, `operator`, `viewer`. The single source of truth for who may do what is `web/src/lib/auth/capabilities.ts` (`CAPABILITY_DEFS`, rendered as the matrix on /admin/pengguna). Capabilities: `lihat_modul` (all) · `unduh_pdf` (all; Viewer only published briefs, `canDownloadBrief`) · `ekspor_csv` (SA, AD, AN, OP) · `buat_draf_laporan` (SA, AD, AN, OP) · `ajukan_laporan` (SA, AD, AN) · `setujui_terbitkan_laporan` (SA, AD; 4-eyes still applies) · `tugaskan_aksi` (SA, AD, AN) · `ubah_status_aksi` (SA, AD, AN, OP) · `profiling_aktor` (SA, AD, AN) · `kelola_pengguna` (SA; AD only Analyst/Operator/Viewer, `manageableRoles`) · `ubah_pengaturan` (SA) · `lihat_log_audit` incl. Kesehatan (SA, AD). User-management rules live in `lib/admin/rules.ts` (max 2 / min 1 active Super Admin, only Super Admin touches SA/AD accounts). Session: idle from the setting (Super Admin ≤ 15 min), absolute from the setting or 30 days with "Ingat saya" (`sessions.remember`; not for Super Admin).

Session internals (`@/lib/auth/session`): `createSession`, `rotateSession`, `revokeCurrentSession`, `revokeUserSessions(userId, exceptTokenHash?)` (call after role change, deactivation, password or MFA reset). Expired rows are deleted daily by the pipeline's retention flow (`bakom-pipeline retention`). Idle timeout 30 min, absolute 12 h, pre-MFA session 10 min. Cookie `__Host-bakom_session` (prod; `bakom_session` on plain-http dev), httpOnly, Secure, SameSite=Lax.
Passwords (`@/lib/auth/password`): `hashPassword`, `verifyPassword`, `passwordProblem(pw)` (≥ 12 chars, 3 of 4 classes; returns an Indonesian message or null).
MFA (`@/lib/auth/totp`, `@/lib/auth/crypto`): `newTotpSecret`, `totpUri`, `verifyTotp(secret, code, lastStep)`, `encryptSecret`/`decryptSecret`. Admin "reset MFA" = `update users set mfa_enabled=false, totp_secret=null, totp_last_step=null` + `revokeUserSessions` + audit `user.mfa_reset`; the user re-enrolls at next login.
Auth server actions (`@/lib/auth/actions`): `loginAction`, `verifyMfaAction`, `confirmMfaSetupAction`, `logoutAction` (use `<form action={logoutAction}>`).

### Audit (mandatory)

```ts
import { writeAudit, auditView } from "@/lib/audit";
await writeAudit({ actorId: user.id, action: "brief.approve", targetType: "brief", targetId: id, meta: { version } });
// Inside a business transaction, pass it as the 2nd argument (last statement), so both commit together:
await sql.begin(async (tx) => { /* … */ await writeAudit({ /* … */ }, tx); });
await auditView(user.id, "/kl/prabowo", { d: date }); // sensitive page reads
```

Write an entry for every login (done), sensitive read (`view.page`), edit, submit, approve, reject, publish, download, user/role change, settings change. Known actions: `auth.*` (`auth.login` meta `remember: true` when "Ingat saya" was ticked), `view.page`, `brief.{create,edit,submit,approve,reject,publish,download}`, `user.{create,update,role_change,deactivate,mfa_reset}`, `settings.update`. `meta` must not contain secrets or private citizens' data. The chain is verified with `verifyAuditChain()` → `{ ok, brokenAt, checked }` (show it on `/admin/kesehatan`). Scripts/pipeline use `appendAudit(sql, entry)` from `@/lib/audit-core`.

### Settings

```ts
import { getSetting, getSettingRecord, getViralConfig, updateSetting } from "@/lib/settings";
const cfg = await getViralConfig(); // { tierGoldMin:55, tierRedMin:72, siagaVmHigh:72, siagaKontraHigh:60, siagaVmMid:60, siagaKontraMid:50 }
const { enabled } = await getSetting("four_eyes"); // 4-eyes: approver must not have authored any version or submitted it
await updateSetting("viral_meter", value, admin.id, expectedVersion); // zod-validated, versioned, audited
```

### Domain helpers (`@/lib/viral`, pure)

`tierOf(vm, cfg)`, `levelOf(vm, kontraPct, cfg)` (never returns `krisis` — L3 is set explicitly), `computeVm({ viralIndex, momentum, triggerBonus }, cal)`, `vmDelta(vm, prev)`, `componentRefs`/`logRange`/`momentumOf`/`percentile` (calibrated formula, mirrors `pipeline/bakom_pipeline/score.py`; calibration = setting `viral_calibration`), labels `TIER_LABEL` (Rendah/Sedang/Tinggi), `LEVEL_LABEL` (Waspada/Siaga/Krisis), `LEVEL_CODE` (L1–L3). Display stored `tier`/`level` from snapshots; recompute only for previews.

### Formatting (`@/lib/format`, client + server)

`fmtNumber(n, {digits, fallback})` → `18.460` · `fmtPercent(91.9)` → `91,9%` · `fmtSigned(12.3)` → `+12,3` · `fmtCompact` → `18,5 rb` · `scoreNarasi(pos, neg)` · `fmtDate(d, pattern?)` → `20 Okt 2026` · `fmtDateLong` → `Selasa, 20 Oktober 2026` · `fmtDateTime` → `20 Okt 2026, 07.30 WIB` · `fmtTime` · `fmtRelative` · `toWibDate(d)`/`todayWib()` → `'YYYY-MM-DD'` · `parseDateParam(v)` · constants `NO_DATA` ("Belum ada data"), `DASH`. Null → `—` by default.

## 7. Components (`@/components/ui`, import from the barrel)

| Component | Props (abridged) | Notes |
|---|---|---|
| `Button` / `ButtonLink` | `variant` primary\|secondary\|ghost\|danger, `size` sm\|md, `icon`, + native button / `next/link` props | `buttonClass(variant,size,cls)` for custom elements |
| `Chip` | `tone` neutral\|gold\|positive\|negative\|negative-solid\|brand, `dot`, `icon` | filled chip; never a left border |
| `TierChip` | `tier`, `vm?` | `VM 66 · Sedang` |
| `LevelChip` | `level` | Waspada gold, Siaga red-soft, Krisis solid red |
| `AlignmentChip` | `alignment` | |
| `SentimentChip` | `sentiment` | |
| `BriefStatusChip` | `status` | Draf / Ditinjau / Terbit |
| `Card` | `title, eyebrow, actions, tone` default\|cream\|sunken, `as`, `headingLevel`, `padded` | cream = takeaway / suggestion panels |
| `KPI` / `KPIRow` | `label, value (number\|string\|null), unit, delta, good` up\|down\|none, `hint, adornment, href, digits` | ≤ 4 per screen |
| `Table<T>` (server) | `columns: Column<T>[] {key, header, render?, sortValue?, align?, className?}`, `rows, rowKey, rowHref?, sort (searchParams.sort), sortParam?, caption, maxHeightClass?, empty?, dense?` | URL sort `?sort=col:desc`; sticky header; `rowHref` makes the whole row a link |
| `Tabs` (client) | `tabs [{value,label,count?}], param='tab', defaultValue?, label` | URL-synced links; read `searchParams[param]` on the server |
| `Drawer` (client) | `open?, onClose? \| closeHref?, title, eyebrow, headerExtra, footer, size md\|lg` | native `<dialog>`; full-width sheet on mobile. Server pages: render when `?item=` is set, `closeHref` = URL without it |
| `Dialog` (client) | `open, onClose, title, description, footer` | confirmations |
| `EmptyState` | `title='Belum ada data', description, icon, action` | |
| `Skeleton` / `PageSkeleton` | `className` | `(app)/loading.tsx` uses `PageSkeleton` |
| `Tooltip` | `content, side` | CSS only; trigger must be focusable |
| `PageHeader` | `eyebrow, title (takeaway h1), description, chips, actions` | one per page |
| `SectionLegend` | `items [{label, color, shape dot\|line\|dash}]` | one per section |
| `Sparkline` | `values (number\|null)[], label (a11y, required), domain?, width?, height?` | color via `text-*` class |
| `BarList` | `items [{key,label,value,display?,href?,color?,sublabel?}], max?, label` | ranked bars |
| `useToast()` | `toast(message, 'info'\|'success'\|'error')` | provider is in the root layout |

Shell (`@/components/shell/*`) is owned by foundation: sidebar, top bar (edition picker, ⌘K palette, bell placeholder, theme toggle, profile menu), mobile nav. Charts: use Recharts in your own client components, colors from CSS vars (`var(--chart-1)`, `var(--positive)` …), following DESIGN.md chart rules. Icons: `lucide-react` only.

## 8. Security baseline (already in place)

- `src/proxy.ts`: per-request nonce CSP (`script-src 'self' 'nonce-…' 'strict-dynamic'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `frame-ancestors 'none'`, …) + auth gate. `next.config.ts`: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS (prod).
- No external scripts, fonts or images: everything self-hosted (next/font). Don't add `<Script src="https://…">`.
- Never `dangerouslySetInnerHTML` unsanitized content. Markdown in briefs: render with a safe renderer (request a dep in your report) or escape.
- Login: argon2id, constant-time unknown-email path, throttling (5 failures / 15 min per email, 20 per IP; 5 bad MFA codes revoke the pre-MFA session), session rotation after MFA, TOTP replay protection.

## 9. Testing

- Unit: vitest (`npm test`), files `*.test.ts(x)`; `@/` alias and a `server-only` stub are configured; jsdom available via `// @vitest-environment jsdom` + `@testing-library/react`.
- Integration: `web/test/int/*.int.test.ts` against `bakom_test` (`npm run test:int` migrates it first). Use `createSql(process.env.TEST_DATABASE_URL)` from `@/lib/db-core` (load env via `import { requireEnv } from "../../scripts/env"`). Never point tests at `bakom_dev`.
- E2E/visual: `playwright-core` with the system Chrome (`chromium.launch({ channel: "chrome" })`) — no browser download. Breakpoints 320/768/1024/1440, both themes.

## 10. Date range

The top-bar chooser (`components/shell/EditionPicker.tsx` + `components/ui/DatePicker.tsx`) offers **Hari ini · 3 hari · 7 hari · 30 hari · Rentang**. The selection lives in the URL; the sidebar and every chooser change keep all other params.

| URL | State (`RangeState` from `@/lib/range`) |
|---|---|
| no param | `{ mode: "day", date: <latest edition> }` (default, unchanged) |
| `?d=YYYY-MM-DD` | `{ mode: "day", date }` if it is an edition, else the latest |
| `?r=3d\|7d\|30d` (+ optional `?d=` as the end) | `{ mode: "range", from, to, preset }`, `to` = `?d` clamped into the data, else the latest edition |
| `?from=YYYY-MM-DD&to=YYYY-MM-DD` | `{ mode: "range", from, to }`, ordered and clamped to [first edition, latest edition]; wins over `?r`/`?d` |

### In a page (server component)

```ts
import { resolvePageRange, issueSeries, articleStats, statementsIn, editionsIn } from "@/lib/queries/range";
import { rankOfficialMentions } from "@/lib/queries/live";
import { coverage, fmtCoverage, rangeDays, fmtSpan } from "@/lib/range";

const page = await resolvePageRange(await searchParams); // null → <EmptyState> (no editions at all)
if (page.state.mode === "day") {
  const date = page.state.date; // exactly what resolveEditionDate() gave: render the single-edition page as before
} else {
  // Range mode: period aggregates over page.span ({from, to}).
  const [vm, art, mentions, stmts] = await Promise.all([
    issueSeries(page.span),
    articleStats(page, { outlets: 10, issues: 5, perIssue: 3 }),
    rankOfficialMentions(page.window, 10),
    statementsIn(page.span),
  ]);
  fmtCoverage(page.coverage);              // "Data tersedia 5 dari 7 hari" (days with an edition)
  fmtCoverage(coverage(vm.days, page.span)); // per dataset: days that have snapshots
}
```

`PageRange` = `{ state, span: {from, to}, first, latest, coverage: {available, total}, window: {from, to} }`. Compute nothing time-based in render: `window` is already resolved (07.00 WIB the day before `from` → 07.00 WIB on `to`, or **now** when `to` is the latest edition).

| Query (`@/lib/queries/range`, server-only) | Returns |
|---|---|
| `editionsIn(span)` | `{date, kind: "curated"\|"pipeline"}[]`, oldest first |
| `issueSeries(span)` | `{ days, issues: IssueSeries[] }`; per issue `points` (only days with a snapshot), `latest {date, vm, tier, level}`, `avgVm`, `peak {vm, date}`, `daysTinggi`, `delta` (last − first VM, null with < 2). Sorted by `avgVm` desc |
| `articleStats(page, {outlets, issues, perIssue})` | `{ total, tagged, outlets[], perDay: {date, articles}[] (only days with articles), issues: LiveIssueGroup[] }` (pipeline articles; stance/sentiment never read) |
| `rankOfficialMentions(page.window, limit)` (`@/lib/queries/live`) | officials named in the window's articles |
| `statementsIn(span)` | statements whose `date` is in the span, newest first, de-duplicated across registers; `editionDate` = the register (provenance) |

Rules for range mode:
- **State coverage honestly**: show `fmtCoverage(...)` next to the period dateline (`.meta`). Days without data are gaps in charts (null points), never zeros or interpolations. A KPI over a period says which days it covers.
- Use `rangeDays(page.span)` for a chart's x-axis; map missing days to `null`.
- Curated sections (statements, Arahan, clusters…) only exist for curated editions: say "Data kurasi s.d. <date>" when the register stops before `span.to`.
- Single-record pages without a period view (`/kl/[slug]`, `/program/[key]`) show the edition at `page.span.to` (the day itself in day mode, the range's last day otherwise), with the usual section fallback.
- Links that should keep the selection: `hrefWith(path, searchParams, state, latest)` / `rangeQuery(searchParams)` from `@/lib/range`. Labels: `rangeLabel(state)` → "Kamis, 22 Okt 2026" / "7 hari · 16–22 Okt 2026"; `fmtSpan(from, to)` → "16–22 Okt 2026".

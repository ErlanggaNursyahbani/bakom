import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import type { Role } from "@/lib/auth";
import { IDLE_TIMEOUT_MS } from "@/lib/auth/session";
import {
  AUDIT_EXPORT_MAX,
  AUDIT_PAGE_SIZE,
  SYSTEM_ACTOR,
  actionPattern,
  wibDayRange,
  type AuditFilter,
} from "@/lib/admin/audit-filter";
import { SESSION_DEFAULTS, sessionSchema, type SessionConfig } from "@/lib/admin/settings-form";

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export interface AdminUserRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  mfaEnabled: boolean;
  createdAt: Date;
  lastLoginAt: Date | null;
  passwordChangedAt: Date;
  activeSessions: number;
}

export function listUsers(): Promise<AdminUserRow[]> {
  return sql<AdminUserRow[]>`
    select u.id, u.email, u.name, u.role, u.active, u.mfa_enabled, u.created_at, u.last_login_at,
           u.password_changed_at,
           (select count(*)::int from sessions s
             where s.user_id = u.id and s.mfa_verified and s.expires_at > now()) as active_sessions
    from users u
    order by u.active desc, u.name, u.email`;
}

export interface UserOption {
  id: string;
  email: string;
  name: string;
}

export function listUserOptions(): Promise<UserOption[]> {
  return sql<UserOption[]>`select id, email, name from users order by name, email`;
}

export interface ActivityRow {
  id: number;
  ts: Date;
  action: string;
  actorEmail: string | null;
  targetType: string | null;
  targetId: string | null;
}

/** Last entries done by or done to a user (drawer on /admin/pengguna). */
export function userActivity(userId: string, limit = 8): Promise<ActivityRow[]> {
  return sql<ActivityRow[]>`
    select a.id, a.ts, a.action, u.email as actor_email, a.target_type, a.target_id
    from audit_log a left join users u on u.id = a.actor_id
    where (a.actor_id = ${userId} or (a.target_type = 'user' and a.target_id = ${userId}))
      and a.action <> 'view.page'
    order by a.id desc limit ${limit}`;
}

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

export interface AuditRow {
  id: number;
  ts: Date;
  actorId: string | null;
  actorEmail: string | null;
  actorName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  meta: Record<string, unknown>;
  ip: string | null;
  prevHash: string;
  hash: string;
}

function likeEscape(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function auditWhere(f: AuditFilter) {
  const { fromTs, toTs } = wibDayRange(f.from, f.to);
  const act = f.action ? actionPattern(f.action) : null;
  const target = f.target ? `%${likeEscape(f.target)}%` : null;
  return sql`
    where true
    ${f.actor === SYSTEM_ACTOR ? sql`and a.actor_id is null` : f.actor ? sql`and a.actor_id = ${f.actor}` : sql``}
    ${act && "exact" in act ? sql`and a.action = ${act.exact}` : sql``}
    ${act && "prefix" in act ? sql`and a.action like ${`${likeEscape(act.prefix)}%`}` : sql``}
    ${fromTs ? sql`and a.ts >= ${fromTs}` : sql``}
    ${toTs ? sql`and a.ts < ${toTs}` : sql``}
    ${target ? sql`and (a.target_type ilike ${target} or a.target_id ilike ${target})` : sql``}`;
}

export async function auditPage(f: AuditFilter, offset: number): Promise<AuditRow[]> {
  return sql<AuditRow[]>`
    select a.id, a.ts, a.actor_id, u.email as actor_email, u.name as actor_name, a.action, a.target_type,
           a.target_id, a.meta, a.ip, a.prev_hash, a.hash
    from audit_log a left join users u on u.id = a.actor_id
    ${auditWhere(f)}
    order by a.id desc
    limit ${AUDIT_PAGE_SIZE} offset ${offset}`;
}

export async function auditCount(f: AuditFilter): Promise<number> {
  const [row] = await sql<{ n: number }[]>`select count(*)::int as n from audit_log a ${auditWhere(f)}`;
  return row.n;
}

export async function auditEntry(id: number): Promise<AuditRow | null> {
  const [row] = await sql<AuditRow[]>`
    select a.id, a.ts, a.actor_id, u.email as actor_email, u.name as actor_name, a.action, a.target_type,
           a.target_id, a.meta, a.ip, a.prev_hash, a.hash
    from audit_log a left join users u on u.id = a.actor_id
    where a.id = ${id}`;
  return row ?? null;
}

export interface ChainCheck {
  at: Date;
  ok: boolean;
  brokenAt: number | null;
  checked: number;
}

/** Result of the last "Verifikasi rantai" run (verifying the whole chain on every page load would not scale). */
export async function lastChainCheck(): Promise<ChainCheck | null> {
  const [row] = await sql<{ ts: Date; meta: { ok?: boolean; brokenAt?: number | null; checked?: number } }[]>`
    select ts, meta from audit_log where action = 'audit.verify' order by id desc limit 1`;
  if (!row || typeof row.meta.ok !== "boolean") return null;
  return { at: row.ts, ok: row.meta.ok, brokenAt: row.meta.brokenAt ?? null, checked: row.meta.checked ?? 0 };
}

export async function auditActions(): Promise<string[]> {
  const rows = await sql<{ action: string }[]>`select distinct action from audit_log order by action`;
  return rows.map((r) => r.action);
}

/** Rows for CSV export, newest first, capped at AUDIT_EXPORT_MAX (+1 so the caller can tell it was cut). */
export function auditExportRows(f: AuditFilter): Promise<AuditRow[]> {
  return sql<AuditRow[]>`
    select a.id, a.ts, a.actor_id, u.email as actor_email, u.name as actor_name, a.action, a.target_type,
           a.target_id, a.meta, a.ip, a.prev_hash, a.hash
    from audit_log a left join users u on u.id = a.actor_id
    ${auditWhere(f)}
    order by a.id desc
    limit ${AUDIT_EXPORT_MAX + 1}`;
}

// ---------------------------------------------------------------------------
// System health
// ---------------------------------------------------------------------------

export interface FlowRow {
  flow: string;
  status: "ok" | "failed" | "running";
  startedAt: Date;
  finishedAt: Date | null;
  rowsIn: number | null;
  rowsOut: number | null;
  error: string | null;
  failures24h: number;
  lastOkAt: Date | null;
}

export function latestRunsPerFlow(): Promise<FlowRow[]> {
  return sql<FlowRow[]>`
    select distinct on (r.flow) r.flow, r.status, r.started_at, r.finished_at, r.rows_in, r.rows_out, r.error,
      (select count(*)::int from pipeline_runs f
        where f.flow = r.flow and f.status = 'failed' and f.started_at > now() - interval '24 hours') as failures_24h,
      (select max(o.finished_at) from pipeline_runs o where o.flow = r.flow and o.status = 'ok') as last_ok_at
    from pipeline_runs r
    order by r.flow, r.started_at desc`;
}

export interface SourceRow {
  source: string;
  lastOkAt: Date | null;
  lastErrorAt: Date | null;
  lastError: string | null;
  items24h: number;
  updatedAt: Date;
}

export function sourceStatuses(): Promise<SourceRow[]> {
  return sql<SourceRow[]>`
    select source, last_ok_at, last_error_at, last_error, items_24h, updated_at
    from source_status order by source`;
}

export interface RecentError {
  kind: "pipeline" | "source";
  name: string;
  at: Date;
  message: string | null;
}

/** Pipeline failures and source errors of the last 7 days, newest first. */
export function recentErrors(limit = 8): Promise<RecentError[]> {
  return sql<RecentError[]>`
    select * from (
      select 'pipeline' as kind, flow as name, coalesce(finished_at, started_at) as at, error as message
      from pipeline_runs where status = 'failed' and started_at > now() - interval '7 days'
      union all
      select 'source', source, last_error_at, last_error
      from source_status where last_error_at > now() - interval '7 days'
    ) e order by at desc limit ${limit}`;
}

export async function latestEdition(): Promise<{ date: string; asOf: Date | null } | null> {
  const [row] = await sql<{ date: string; asOf: Date | null }[]>`
    select date, as_of from editions order by date desc limit 1`;
  return row ?? null;
}

export interface DbHealth {
  ok: boolean;
  latencyMs: number | null;
  serverVersion: string | null;
  applied: string[];
  pending: string[];
  error: string | null;
}

const MIGRATIONS_DIR = path.resolve(process.cwd(), "..", "db", "migrations");

export async function dbHealth(): Promise<DbHealth> {
  const t0 = performance.now();
  try {
    const [{ serverVersion }] = await sql<{ serverVersion: string }[]>`select current_setting('server_version') as server_version`;
    const latencyMs = Math.round(performance.now() - t0);
    const applied = (await sql<{ name: string }[]>`select name from schema_migrations order by name`).map((r) => r.name);
    // shortcut: reads db/migrations relative to web/ cwd; a deployment without the repo shows pending as empty.
    const files = await readdir(MIGRATIONS_DIR).catch(() => [] as string[]);
    const pending = files.filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f) && !applied.includes(f)).sort();
    return { ok: true, latencyMs, serverVersion, applied, pending, error: null };
  } catch (e) {
    return { ok: false, latencyMs: null, serverVersion: null, applied: [], pending: [], error: (e as Error).message };
  }
}

export interface AppInfo {
  version: string | null;
  commit: string | null;
  node: string;
}

/** package.json version + git commit (APP_COMMIT env, else read from the repo's .git). */
export async function appInfo(): Promise<AppInfo> {
  const read = (p: string) => readFile(p, "utf8").catch(() => null);
  const pkg = await read(path.resolve(process.cwd(), "package.json"));
  const version = pkg ? ((JSON.parse(pkg) as { version?: string }).version ?? null) : null;
  let commit = process.env.APP_COMMIT ?? null;
  if (!commit) {
    const git = path.resolve(process.cwd(), "..", ".git");
    const head = (await read(path.join(git, "HEAD")))?.trim() ?? null;
    if (head?.startsWith("ref: ")) {
      const ref = head.slice(5);
      commit =
        (await read(path.join(git, ref)))?.trim() ??
        (await read(path.join(git, "packed-refs")))?.split("\n").find((l) => l.endsWith(` ${ref}`))?.split(" ")[0] ??
        null;
    } else {
      commit = head;
    }
  }
  return { version, commit: commit ? commit.slice(0, 7) : null, node: process.version };
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export interface SettingVersion {
  key: string;
  version: number;
  value: unknown;
  updatedAt: Date;
  updatedByEmail: string | null;
}

export function settingsHistory(limit = 12): Promise<SettingVersion[]> {
  return sql<SettingVersion[]>`
    select h.key, h.version, h.value, h.updated_at, u.email as updated_by_email
    from settings_history h left join users u on u.id = h.updated_by
    order by h.updated_at desc, h.version desc limit ${limit}`;
}

export async function getSessionSetting(): Promise<{ value: SessionConfig; version: number }> {
  const [row] = await sql<{ value: unknown; version: number }[]>`
    select value, version from settings where key = 'session'`;
  const parsed = row ? sessionSchema.safeParse(row.value) : null;
  return { value: parsed?.success ? parsed.data : SESSION_DEFAULTS, version: row?.version ?? 0 };
}

/** Versioned write of the "session" setting, mirroring lib/settings.ts updateSetting (history + audit). */
export async function updateSessionSetting(value: SessionConfig, actorId: string, expectedVersion: number): Promise<void> {
  const parsed = sessionSchema.parse(value);
  const saved = await sql.begin(async (tx) => {
    const [cur] = await tx<{ version: number; value: unknown }[]>`
      select version, value from settings where key = 'session' for update`;
    if ((cur?.version ?? 0) !== expectedVersion) throw new Error("Pengaturan sudah diubah pengguna lain. Muat ulang halaman.");
    const version = (cur?.version ?? 0) + 1;
    await tx`
      insert into settings (key, value, version, updated_by, updated_at)
      values ('session', ${tx.json(parsed)}, ${version}, ${actorId}, now())
      on conflict (key) do update set value = excluded.value, version = excluded.version,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at`;
    await tx`
      insert into settings_history (key, version, value, updated_by)
      values ('session', ${version}, ${tx.json(parsed)}, ${actorId})`;
    return { version, previous: cur?.value ?? null };
  });
  await writeAudit({
    actorId,
    action: "settings.update",
    targetType: "setting",
    targetId: "session",
    meta: { version: saved.version, previous: saved.previous, value: parsed },
  });
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export interface MySessionRow {
  tokenHash: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  ip: string | null;
  userAgent: string | null;
}

export function mySessions(userId: string): Promise<MySessionRow[]> {
  return sql<MySessionRow[]>`
    select token_hash, created_at, last_seen_at, expires_at, ip, user_agent
    from sessions
    where user_id = ${userId} and mfa_verified and expires_at > now()
      and last_seen_at > now() - make_interval(secs => ${IDLE_TIMEOUT_MS / 1000})
    order by last_seen_at desc`;
}

export interface MyAccount {
  createdAt: Date;
  lastLoginAt: Date | null;
  passwordChangedAt: Date;
  /** True when the current password was set by an admin (create / reset) and not changed since. */
  temporaryPassword: boolean;
}

export async function myAccount(userId: string): Promise<MyAccount> {
  const [row] = await sql<MyAccount[]>`
    select u.created_at, u.last_login_at, u.password_changed_at,
      coalesce((
        select a.action in ('user.create', 'user.password_reset') and a.actor_id is distinct from ${userId}::uuid
        from audit_log a
        where (a.action in ('user.create', 'user.password_reset') and a.target_type = 'user' and a.target_id = ${userId})
           or (a.action = 'auth.password_changed' and a.actor_id = ${userId})
        order by a.id desc limit 1
      ), false) as temporary_password
    from users u where u.id = ${userId}`;
  return row;
}

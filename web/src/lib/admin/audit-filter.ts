import { parseDateParam } from "@/lib/format";

/** Audit-log viewer: URL filter parsing, pagination and CSV encoding (pure). */

export const AUDIT_PAGE_SIZE = 50;
export const AUDIT_EXPORT_MAX = 50_000;
export const SYSTEM_ACTOR = "system";

export interface AuditFilter {
  /** user uuid, or "system" for entries without an actor (seed, pipeline, failed logins). */
  actor: string | null;
  /** exact action ("brief.publish") or a group ("auth.*"). */
  action: string | null;
  /** WIB calendar days, inclusive. */
  from: string | null;
  to: string | null;
  /** matches target_type or target_id (case-insensitive substring). */
  target: string | null;
  page: number;
}

type Sp = Record<string, string | string[] | undefined>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTION_RE = /^[a-z][a-z0-9_]*(\.(\*|[a-z0-9_]+))?$/;

function one(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return s?.trim() || undefined;
}

export function parseAuditFilter(sp: Sp): AuditFilter {
  const actorRaw = one(sp.actor);
  const actor = actorRaw && (actorRaw === SYSTEM_ACTOR || UUID_RE.test(actorRaw)) ? actorRaw.toLowerCase() : null;
  const actionRaw = one(sp.action);
  const action = actionRaw && actionRaw.length <= 64 && ACTION_RE.test(actionRaw) ? actionRaw : null;
  let from = parseDateParam(one(sp.from));
  let to = parseDateParam(one(sp.to));
  if (from && to && from > to) [from, to] = [to, from];
  const targetRaw = one(sp.target);
  const target = targetRaw ? targetRaw.slice(0, 100) : null;
  const pageNum = Number.parseInt(one(sp.page) ?? "1", 10);
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? Math.min(pageNum, 100_000) : 1;
  return { actor, action, from, to, target, page };
}

/** WIB day range -> UTC instants: [from 00:00 WIB, (to + 1 day) 00:00 WIB). */
export function wibDayRange(from: string | null, to: string | null): { fromTs: Date | null; toTs: Date | null } {
  const fromTs = from ? new Date(`${from}T00:00:00+07:00`) : null;
  let toTs: Date | null = null;
  if (to) {
    toTs = new Date(`${to}T00:00:00+07:00`);
    toTs.setUTCDate(toTs.getUTCDate() + 1);
  }
  return { fromTs, toTs };
}

/** Action group filter: "auth.*" -> LIKE prefix "auth.%"; exact otherwise. */
export function actionPattern(action: string): { exact: string } | { prefix: string } {
  return action.endsWith(".*") ? { prefix: `${action.slice(0, -1)}` } : { exact: action };
}

/** Query string for links (pagination, CSV) — keeps filters, drops empty values. */
export function filterQuery(f: AuditFilter, overrides: Partial<AuditFilter> = {}): string {
  const merged = { ...f, ...overrides };
  const p = new URLSearchParams();
  if (merged.actor) p.set("actor", merged.actor);
  if (merged.action) p.set("action", merged.action);
  if (merged.from) p.set("from", merged.from);
  if (merged.to) p.set("to", merged.to);
  if (merged.target) p.set("target", merged.target);
  if (merged.page && merged.page > 1) p.set("page", String(merged.page));
  const qs = p.toString();
  return qs ? `?${qs}` : "";
}

export function hasActiveFilter(f: AuditFilter): boolean {
  return Boolean(f.actor || f.action || f.from || f.to || f.target);
}

export interface PageInfo {
  page: number;
  pages: number;
  offset: number;
  hasPrev: boolean;
  hasNext: boolean;
  firstRow: number;
  lastRow: number;
}

export function pageInfo(total: number, page: number, size = AUDIT_PAGE_SIZE): PageInfo {
  const pages = Math.max(1, Math.ceil(total / size));
  const p = Math.min(Math.max(1, page), pages);
  const offset = (p - 1) * size;
  return {
    page: p,
    pages,
    offset,
    hasPrev: p > 1,
    hasNext: p < pages,
    firstRow: total === 0 ? 0 : offset + 1,
    lastRow: Math.min(total, offset + size),
  };
}

/**
 * One CSV cell (RFC 4180). Cells starting with = + - @ tab or CR get a leading apostrophe so a
 * spreadsheet never evaluates them as formulas (CSV injection).
 */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n;]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvRow(values: unknown[]): string {
  return `${values.map(csvCell).join(",")}\r\n`;
}

export const AUDIT_CSV_HEADER = [
  "id",
  "waktu_utc",
  "waktu_wib",
  "aktor_email",
  "aksi",
  "target_tipe",
  "target_id",
  "ip",
  "meta",
  "prev_hash",
  "hash",
];

// ---------------------------------------------------------------------------
// Presentation of action names
// ---------------------------------------------------------------------------

export type ActionTone = "neutral" | "gold" | "positive" | "negative" | "brand";

const ACTION_LABEL: Record<string, string> = {
  "auth.login": "Masuk (kata sandi)",
  "auth.login_failed": "Gagal masuk",
  "auth.locked": "Masuk dikunci",
  "auth.mfa_enrolled": "MFA diaktifkan",
  "auth.mfa_verified": "MFA terverifikasi",
  "auth.mfa_failed": "Kode MFA salah",
  "auth.logout": "Keluar",
  "auth.logout_all": "Keluar dari semua perangkat",
  "auth.session_revoked": "Sesi dicabut",
  "auth.password_changed": "Kata sandi diubah",
  "auth.password_change_failed": "Gagal ubah kata sandi",
  "view.page": "Membuka halaman",
  "brief.create": "Brief dibuat",
  "brief.edit": "Brief disunting",
  "brief.submit": "Brief diajukan",
  "brief.approve": "Brief disetujui",
  "brief.reject": "Brief ditolak",
  "brief.publish": "Brief diterbitkan",
  "brief.download": "PDF diunduh",
  "user.create": "Pengguna dibuat",
  "user.update": "Pengguna diubah",
  "user.role_change": "Peran diubah",
  "user.deactivate": "Pengguna dinonaktifkan",
  "user.reactivate": "Pengguna diaktifkan kembali",
  "user.mfa_reset": "MFA diatur ulang",
  "user.password_reset": "Kata sandi diatur ulang",
  "settings.update": "Pengaturan diubah",
  "audit.export": "Log audit diekspor",
  "audit.verify": "Rantai audit diperiksa",
};

export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action;
}

export function actionTone(action: string): ActionTone {
  if (/(failed|locked)$/.test(action) || action === "user.deactivate" || action === "brief.reject") return "negative";
  if (/^(user\.(role_change|mfa_reset|password_reset)|settings\.update|audit\.export)$/.test(action)) return "gold";
  if (action === "brief.publish" || action === "brief.approve" || action === "user.reactivate") return "positive";
  return "neutral";
}

/** Group options for the action filter ("auth.*" …) derived from the distinct actions present. */
export function actionGroups(actions: string[]): string[] {
  const groups = new Set(actions.map((a) => a.split(".")[0]).filter(Boolean));
  return [...groups].sort().map((g) => `${g}.*`);
}

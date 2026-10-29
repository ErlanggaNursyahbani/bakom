/**
 * Roles and capabilities: the single source of truth for who may do what (COMINT v4.5 Admin, 5 tiers).
 * Pure and client-safe: server code guards with requireCapability()/getApiUser({ capability }) from
 * "@/lib/auth"; UI hides or disables controls with can(). The /admin/pengguna matrix renders this map.
 */

export const ROLES = ["super_admin", "admin", "analyst", "operator", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  analyst: "Analyst",
  operator: "Operator",
  viewer: "Viewer",
};

export const CAPABILITIES = [
  "lihat_modul",
  "unduh_pdf",
  "ekspor_csv",
  "buat_draf_laporan",
  "ajukan_laporan",
  "setujui_terbitkan_laporan",
  "tugaskan_aksi",
  "ubah_status_aksi",
  "profiling_aktor",
  "kelola_pengguna",
  "ubah_pengaturan",
  "lihat_log_audit",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

/** true = full, false = none, string = allowed with the limit named (enforced by its own rule below). */
export type Grant = boolean | string;

interface CapabilityDef {
  label: string;
  grants: Record<Role, Grant>;
}

const all = (v: Grant, viewer: Grant = v): Record<Role, Grant> => ({
  super_admin: v,
  admin: v,
  analyst: v,
  operator: v,
  viewer,
});

export const CAPABILITY_DEFS: Record<Capability, CapabilityDef> = {
  lihat_modul: { label: "Lihat semua modul & Knowledge Management", grants: all(true) },
  unduh_pdf: { label: "Unduh laporan PDF", grants: all(true, "Hanya laporan terbit") },
  ekspor_csv: { label: "Ekspor data (CSV)", grants: all(true, false) },
  buat_draf_laporan: { label: "Buat & edit draf laporan", grants: all(true, false) },
  ajukan_laporan: {
    label: "Ajukan laporan untuk persetujuan",
    grants: { super_admin: true, admin: true, analyst: true, operator: false, viewer: false },
  },
  setujui_terbitkan_laporan: {
    label: "Setujui & terbitkan laporan (empat mata)",
    grants: { super_admin: true, admin: true, analyst: false, operator: false, viewer: false },
  },
  tugaskan_aksi: {
    label: "Tugaskan aksi tindak lanjut",
    grants: { super_admin: true, admin: true, analyst: true, operator: false, viewer: false },
  },
  ubah_status_aksi: { label: "Ubah status aksi", grants: all(true, false) },
  profiling_aktor: {
    label: "Profiling aktor & jaringan",
    grants: { super_admin: true, admin: true, analyst: true, operator: false, viewer: false },
  },
  kelola_pengguna: {
    label: "Kelola pengguna",
    grants: { super_admin: true, admin: "Hanya Analyst, Operator, Viewer", analyst: false, operator: false, viewer: false },
  },
  ubah_pengaturan: {
    label: "Ubah ambang Viral Meter, empat mata & sesi",
    grants: { super_admin: true, admin: false, analyst: false, operator: false, viewer: false },
  },
  lihat_log_audit: {
    label: "Lihat log audit & kesehatan sistem",
    grants: { super_admin: true, admin: true, analyst: false, operator: false, viewer: false },
  },
};

export function grantOf(role: Role, cap: Capability): Grant {
  return CAPABILITY_DEFS[cap].grants[role] ?? false;
}

/** May this user use `cap` at all? A limited grant (string) counts; its limit is checked by the rule for it. */
export function can(user: { role: Role } | null | undefined, cap: Capability): boolean {
  return !!user && grantOf(user.role, cap) !== false;
}

/** unduh_pdf's limit: a Viewer downloads published briefs only. */
export function canDownloadBrief(user: { role: Role }, status: string): boolean {
  const g = grantOf(user.role, "unduh_pdf");
  return g === true || (g !== false && status === "published");
}

/** kelola_pengguna's limit: the roles an actor may assign to, or change on, another account. */
export function manageableRoles(actor: Role): readonly Role[] {
  if (actor === "super_admin") return ROLES;
  if (actor === "admin") return ["analyst", "operator", "viewer"];
  return [];
}

/** The "Sistem" area (/admin/*, its menu items): Super Admin and Admin. Each page still checks its own capability. */
export function canOpenSystemArea(user: { role: Role } | null | undefined): boolean {
  return can(user, "kelola_pengguna") || can(user, "lihat_log_audit") || can(user, "ubah_pengaturan");
}

/** v4.5 rule: at most 2 active Super Admins (1 working + 1 break-glass); at least 1 always. */
export const MAX_SUPER_ADMINS = 2;
/** Super Admin sessions end after 15 idle minutes (or the setting, if shorter). */
export const SUPER_ADMIN_IDLE_MINUTES = 15;
/** Demo mode (lib/auth/demo.ts): minimum idle timeout for every tier, 8 hours. */
export const DEMO_IDLE_MINUTES = 8 * 60;
/** "Ingat saya": absolute lifetime of a remembered session (idle timeout still applies). */
export const REMEMBER_DAYS = 30;

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

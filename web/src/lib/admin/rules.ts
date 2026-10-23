import { randomInt } from "node:crypto";
import type { ChipTone } from "@/components/ui/Chip";
import {
  MAX_SUPER_ADMINS,
  REMEMBER_DAYS,
  ROLE_LABEL,
  SUPER_ADMIN_IDLE_MINUTES,
  manageableRoles,
  type Role,
} from "@/lib/auth/capabilities";

/** Pure guard rules for user management (no DB). Server actions call these inside a locked transaction. */

export { ROLE_LABEL, type Role };

export interface Actor {
  id: string;
  role: Role;
}

export interface TargetUser {
  id: string;
  role: Role;
  active: boolean;
}

export type RuleResult = { ok: true } | { ok: false; error: string };

const OK: RuleResult = { ok: true };
const fail = (error: string): RuleResult => ({ ok: false, error });

const NOT_YOURS = "Hanya Super Admin yang dapat mengubah akun Super Admin atau Admin.";
const LAST_SUPER = "Harus tetap ada minimal satu Super Admin aktif. Angkat Super Admin lain terlebih dahulu.";
const MAX_SUPER = `Super Admin aktif maksimal ${MAX_SUPER_ADMINS} akun.`;

const manages = (actor: Actor, role: Role) => manageableRoles(actor.role).includes(role);

/** `activeSuperAdmins` = active Super Admins right now (including the target if it is one). */
export function checkCreate(actor: Actor, role: Role, activeSuperAdmins: number): RuleResult {
  if (!manages(actor, role)) return fail(`Anda tidak dapat membuat akun ${ROLE_LABEL[role]}.`);
  if (role === "super_admin" && activeSuperAdmins >= MAX_SUPER_ADMINS) return fail(MAX_SUPER);
  return OK;
}

export function checkRoleChange(actor: Actor, target: TargetUser, newRole: Role, activeSuperAdmins: number): RuleResult {
  if (target.role === newRole) return fail("Peran tidak berubah.");
  if (actor.id === target.id) return fail("Anda tidak dapat mengubah peran akun sendiri. Minta Super Admin lain.");
  if (!manages(actor, target.role)) return fail(NOT_YOURS);
  if (!manages(actor, newRole)) return fail(`Anda tidak dapat memberi peran ${ROLE_LABEL[newRole]}.`);
  if (target.role === "super_admin" && target.active && activeSuperAdmins <= 1) return fail(LAST_SUPER);
  if (newRole === "super_admin" && target.active && activeSuperAdmins >= MAX_SUPER_ADMINS) return fail(MAX_SUPER);
  return OK;
}

export function checkSetActive(actor: Actor, target: TargetUser, active: boolean, activeSuperAdmins: number): RuleResult {
  if (target.active === active) return fail(active ? "Akun sudah aktif." : "Akun sudah nonaktif.");
  if (!active && actor.id === target.id) return fail("Anda tidak dapat menonaktifkan akun sendiri.");
  if (!manages(actor, target.role)) return fail(NOT_YOURS);
  if (target.role === "super_admin" && !active && activeSuperAdmins <= 1) return fail(LAST_SUPER);
  if (target.role === "super_admin" && active && activeSuperAdmins >= MAX_SUPER_ADMINS) return fail(MAX_SUPER);
  return OK;
}

/** MFA and password resets of your own account go through /profil (they need your current credentials). */
export function checkCredentialReset(actor: Actor, target: TargetUser): RuleResult {
  if (actor.id === target.id) return fail("Untuk akun sendiri, gunakan halaman Profil.");
  if (!manages(actor, target.role)) return fail(NOT_YOURS);
  return OK;
}

/** Tier cards on /admin/pengguna (v4.5 Admin), describing what each tier can do in this app. */
export const TIER_INFO: Record<Role, { code: string; tone: ChipTone; limit: string; summary: string }> = {
  super_admin: {
    code: "SA",
    tone: "orange",
    limit: `Maks. ${MAX_SUPER_ADMINS} akun aktif`,
    summary:
      "Pemilik sistem. Satu-satunya yang mengangkat atau menurunkan Super Admin dan Admin, dan mengubah ambang Viral Meter, prinsip empat mata serta batas sesi.",
  },
  admin: {
    code: "AD",
    tone: "accent",
    limit: "Sesuai kebutuhan",
    summary:
      "Mengelola akun Analyst, Operator dan Viewer, menyetujui dan menerbitkan laporan, membaca log audit dan kesehatan sistem. Pengaturan hanya dibaca.",
  },
  analyst: {
    code: "AN",
    tone: "blue",
    limit: "Sesuai kebutuhan",
    summary: "Menyusun dan mengajukan laporan, menjalankan profiling aktor, menugaskan aksi tindak lanjut dan mengekspor data.",
  },
  operator: {
    code: "OP",
    tone: "gold",
    limit: "Sesuai kebutuhan",
    summary: "Membuat draf laporan dari templat dan memperbarui status aksi. Tidak bisa mengajukan, menyetujui atau menerbitkan.",
  },
  viewer: {
    code: "VW",
    tone: "neutral",
    limit: "Tidak dibatasi",
    summary: "Pimpinan dan K/L mitra: membaca semua modul dan mengunduh laporan yang sudah terbit. Tanpa akses ubah.",
  },
};

/** "Aturan tier akun": every line is enforced in code (guards above, lib/auth, lib/reports/workflow). */
export function tierRules(s: { idleMinutes: number; absoluteHours: number; fourEyes: boolean }): string[] {
  const superIdle = Math.min(s.idleMinutes, SUPER_ADMIN_IDLE_MINUTES);
  return [
    `Super Admin aktif maksimal ${MAX_SUPER_ADMINS} akun dan minimal 1; akun sendiri tidak bisa diturunkan atau dinonaktifkan.`,
    "Akun Super Admin dan Admin hanya diubah oleh Super Admin (peran, status, kata sandi, MFA). Admin mengelola Analyst, Operator dan Viewer.",
    "MFA (TOTP) wajib untuk semua tier sebelum modul apa pun terbuka, lebih ketat dari v4.5 yang hanya mewajibkannya untuk Super Admin, Admin dan Analyst.",
    `Sesi berakhir setelah ${s.idleMinutes} menit tanpa aktivitas (Super Admin ${superIdle} menit) dan paling lama ${s.absoluteHours} jam, atau ${REMEMBER_DAYS} hari dengan "Ingat saya". "Ingat saya" tidak berlaku untuk Super Admin.`,
    s.fourEyes
      ? "Prinsip empat mata aktif: laporan diterbitkan Admin atau Super Admin yang tidak ikut menulis atau mengajukannya. Operator hanya menyusun draf."
      : "Prinsip empat mata sedang dimatikan: Admin atau Super Admin boleh menerbitkan laporan yang ikut ia tulis. Operator hanya menyusun draf.",
    "Viewer hanya mengunduh laporan yang sudah terbit.",
    "Setiap perubahan peran, status, kredensial, ekspor dan pengaturan tercatat di log audit berantai hash.",
  ];
}

// No look-alike characters (0/O, 1/l/I) so a temporary password can be read out or typed from a screen.
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGIT = "23456789";
const SYMBOL = "!@#$%*?-_";
const ALL = LOWER + UPPER + DIGIT + SYMBOL;

/** Random temporary password that satisfies passwordProblem(): all four classes, CSPRNG. */
export function generateTempPassword(length = 16): string {
  if (length < 12) throw new Error("Panjang kata sandi sementara minimal 12");
  const pick = (set: string) => set[randomInt(set.length)];
  const chars = [pick(LOWER), pick(UPPER), pick(DIGIT), pick(SYMBOL)];
  while (chars.length < length) chars.push(pick(ALL));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** "12 pengguna aktif, 2 belum mengaktifkan MFA." — the factual takeaway for /admin/pengguna. */
export function usersHeadline(counts: { active: number; withoutMfa: number; inactive: number }): string {
  const parts = [`${fmtInt(counts.active)} pengguna aktif`];
  parts.push(counts.withoutMfa > 0 ? `${fmtInt(counts.withoutMfa)} belum mengaktifkan MFA` : "semua sudah memakai MFA");
  return `${parts.join(", ")}.`;
}

function fmtInt(n: number): string {
  return new Intl.NumberFormat("id-ID").format(n);
}

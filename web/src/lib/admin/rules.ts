import { randomInt } from "node:crypto";

/** Pure guard rules for user management (no DB). Server actions call these inside a locked transaction. */

export type Role = "admin" | "user";

export interface TargetUser {
  id: string;
  role: Role;
  active: boolean;
}

export type RuleResult = { ok: true } | { ok: false; error: string };

const OK: RuleResult = { ok: true };
const fail = (error: string): RuleResult => ({ ok: false, error });

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", user: "Pengguna" };

/** `activeAdmins` = number of active admins right now (including the target if it is one). */
export function checkRoleChange(actorId: string, target: TargetUser, newRole: Role, activeAdmins: number): RuleResult {
  if (target.role === newRole) return fail("Peran tidak berubah.");
  if (actorId === target.id) return fail("Anda tidak dapat mengubah peran akun sendiri. Minta admin lain.");
  if (target.role === "admin" && target.active && activeAdmins <= 1) {
    return fail("Tidak bisa menurunkan admin aktif terakhir. Jadikan pengguna lain admin terlebih dahulu.");
  }
  return OK;
}

export function checkSetActive(actorId: string, target: TargetUser, active: boolean, activeAdmins: number): RuleResult {
  if (target.active === active) return fail(active ? "Akun sudah aktif." : "Akun sudah nonaktif.");
  if (!active && actorId === target.id) return fail("Anda tidak dapat menonaktifkan akun sendiri.");
  if (!active && target.role === "admin" && activeAdmins <= 1) {
    return fail("Tidak bisa menonaktifkan admin aktif terakhir.");
  }
  return OK;
}

/** MFA and password resets of your own account go through /profil (they need your current credentials). */
export function checkCredentialReset(actorId: string, target: TargetUser): RuleResult {
  if (actorId === target.id) return fail("Untuk akun sendiri, gunakan halaman Profil.");
  return OK;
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

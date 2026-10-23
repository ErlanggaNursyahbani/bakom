"use server";

// Every export is a public server-action endpoint: each one calls requireCapability() and validates with zod.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql, type TxSql } from "@/lib/db";
import { verifyAuditChain, writeAudit } from "@/lib/audit";
import { requireCapability } from "@/lib/auth";
import { ROLES } from "@/lib/auth/capabilities";
import { hashPassword } from "@/lib/auth/password";
import { revokeUserSessions } from "@/lib/auth/session";
import { updateSetting } from "@/lib/settings";
import { updateSessionSetting } from "@/lib/queries/admin";
import { notifyAccount } from "@/lib/queries/notifications";
import type { ActionState, ChainState } from "./form-state";
import {
  ROLE_LABEL,
  checkCreate,
  checkCredentialReset,
  checkRoleChange,
  checkSetActive,
  generateTempPassword,
  type Role,
  type RuleResult,
} from "./rules";
import { parseFormNumber, viralFromForm, viralProblem } from "./settings-form";

const done = (r: Omit<ActionState, "at">): ActionState => ({ ...r, at: Date.now() });

function errorMessage(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? "Data tidak valid.";
  return e instanceof Error ? e.message : "Terjadi kesalahan. Coba lagi.";
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

const createSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email tidak valid.").max(254),
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(120),
  role: z.enum(ROLES, "Pilih peran."),
});

/** Lock the active Super Admins (so two requests can't break the 1..2 limit together) and count them. */
async function lockSuperAdmins(tx: TxSql): Promise<number> {
  return (await tx`select id from users where role = 'super_admin' and active for update`).length;
}

export async function createUserAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireCapability("kelola_pengguna");
  const parsed = createSchema.safeParse({ email: form.get("email"), name: form.get("name"), role: form.get("role") });
  if (!parsed.success) return done({ error: parsed.error.issues[0]?.message });
  const { email, name, role } = parsed.data;

  const temp = generateTempPassword();
  const tempHash = await hashPassword(temp);
  const created = await sql.begin(async (tx) => {
    const rule = checkCreate(admin, role, await lockSuperAdmins(tx));
    if (!rule.ok) return { error: rule.error };
    const [row] = await tx<{ id: string }[]>`
      insert into users (email, name, role, password_hash, mfa_enabled, must_change_password)
      values (${email}, ${name}, ${role}, ${tempHash}, false, true)
      on conflict (email) do nothing
      returning id`;
    if (row) await notifyAccount(tx, row.id, "created");
    if (row) await writeAudit({ actorId: admin.id, action: "user.create", targetType: "user", targetId: row.id, meta: { email, role } }, tx);
    return row ?? { error: "Email sudah terdaftar." };
  });
  if ("error" in created) return done({ error: created.error });

  revalidatePath("/admin/pengguna");
  return done({ ok: true, message: `${name} ditambahkan sebagai ${ROLE_LABEL[role]}.`, secret: temp });
}

const OPS = ["role", "deactivate", "reactivate", "reset_mfa", "reset_password"] as const;
type Op = (typeof OPS)[number];

const updateSchema = z.object({
  userId: z.string().uuid(),
  op: z.enum(OPS),
  role: z.enum(ROLES).optional(),
});

const OP_AUDIT: Record<Op, string> = {
  role: "user.role_change",
  deactivate: "user.deactivate",
  reactivate: "user.reactivate",
  reset_mfa: "user.mfa_reset",
  reset_password: "user.password_reset",
};

export async function updateUserAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireCapability("kelola_pengguna");
  const parsed = updateSchema.safeParse({
    userId: form.get("userId"),
    op: form.get("op"),
    role: form.get("role") || undefined,
  });
  if (!parsed.success) return done({ error: "Permintaan tidak valid." });
  const { userId, op, role } = parsed.data;
  if (op === "role" && !role) return done({ error: "Pilih peran baru." });

  const temp = op === "reset_password" ? generateTempPassword() : null;
  const tempHash = temp ? await hashPassword(temp) : null;

  // Lock the active Super Admins + the target so two Super Admins can't demote each other at the same moment.
  const result = await sql.begin(async (tx) => {
    const supers = await lockSuperAdmins(tx);
    const [target] = await tx<{ id: string; email: string; name: string; role: Role; active: boolean }[]>`
      select id, email, name, role, active from users where id = ${userId} for update`;
    if (!target) return { error: "Pengguna tidak ditemukan." } as const;

    const rule: RuleResult =
      op === "role"
        ? checkRoleChange(admin, target, role!, supers)
        : op === "deactivate" || op === "reactivate"
          ? checkSetActive(admin, target, op === "reactivate", supers)
          : checkCredentialReset(admin, target);
    if (!rule.ok) return { error: rule.error } as const;

    if (op === "role") await tx`update users set role = ${role!}, updated_at = now() where id = ${userId}`;
    if (op === "deactivate") await tx`update users set active = false, updated_at = now() where id = ${userId}`;
    if (op === "reactivate") await tx`update users set active = true, updated_at = now() where id = ${userId}`;
    if (op === "reset_mfa") {
      await tx`update users set mfa_enabled = false, totp_secret = null, totp_last_step = null, updated_at = now()
               where id = ${userId}`;
      await notifyAccount(tx, userId, "mfa_reset");
    }
    if (op === "reset_password") {
      await tx`update users set password_hash = ${tempHash!}, password_changed_at = now(), must_change_password = true,
                 updated_at = now()
               where id = ${userId}`;
      await notifyAccount(tx, userId, "password_reset");
    }
    await writeAudit(
      {
        actorId: admin.id,
        action: OP_AUDIT[op],
        targetType: "user",
        targetId: userId,
        meta: op === "role" ? { email: target.email, from: target.role, to: role } : { email: target.email },
      },
      tx,
    );
    return { target } as const;
  });
  if ("error" in result) return done({ error: result.error });
  const { target } = result;

  if (op !== "reactivate") await revokeUserSessions(userId);
  revalidatePath("/admin/pengguna");

  const who = target.name || target.email;
  const message: Record<Op, string> = {
    role: `Peran ${who} kini ${ROLE_LABEL[role ?? target.role]}. Semua sesinya diakhiri.`,
    deactivate: `${who} dinonaktifkan dan semua sesinya diakhiri.`,
    reactivate: `${who} aktif kembali.`,
    reset_mfa: `MFA ${who} diatur ulang. Ia wajib mendaftarkan MFA saat masuk berikutnya.`,
    reset_password: `Kata sandi sementara untuk ${who} dibuat. Semua sesinya diakhiri.`,
  };
  return done({ ok: true, message: message[op], secret: temp ?? undefined });
}

// ---------------------------------------------------------------------------
// Audit chain
// ---------------------------------------------------------------------------

export async function verifyChainAction(): Promise<ChainState> {
  const admin = await requireCapability("lihat_log_audit");
  try {
    const r = await verifyAuditChain();
    await writeAudit({ actorId: admin.id, action: "audit.verify", meta: r });
    return { ...r, at: Date.now() };
  } catch (e) {
    return { error: errorMessage(e), at: Date.now() };
  }
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function versionOf(form: FormData): number {
  const v = Number.parseInt(String(form.get("version") ?? ""), 10);
  return Number.isFinite(v) && v >= 0 ? v : -1;
}

export async function saveViralAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireCapability("ubah_pengaturan");
  const cfg = viralFromForm(form);
  const problem = viralProblem(cfg);
  if (problem) return done({ error: problem });
  try {
    const saved = await updateSetting("viral_meter", cfg, admin.id, versionOf(form));
    revalidatePath("/admin/pengaturan");
    return done({ ok: true, message: `Ambang Viral Meter tersimpan (versi ${saved.version}).` });
  } catch (e) {
    return done({ error: errorMessage(e) });
  }
}

export async function saveFourEyesAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireCapability("ubah_pengaturan");
  const enabled = form.get("enabled") === "on";
  try {
    const saved = await updateSetting("four_eyes", { enabled }, admin.id, versionOf(form));
    revalidatePath("/admin/pengaturan");
    return done({
      ok: true,
      message: `Prinsip empat mata ${enabled ? "diaktifkan" : "dimatikan"} (versi ${saved.version}).`,
    });
  } catch (e) {
    return done({ error: errorMessage(e) });
  }
}

export async function saveSessionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireCapability("ubah_pengaturan");
  try {
    await updateSessionSetting(
      { idleMinutes: parseFormNumber(form.get("idleMinutes")), absoluteHours: parseFormNumber(form.get("absoluteHours")) },
      admin.id,
      versionOf(form),
    );
    revalidatePath("/admin/pengaturan");
    return done({ ok: true, message: "Batas waktu sesi tersimpan." });
  } catch (e) {
    return done({ error: errorMessage(e) });
  }
}

"use server";

// Public server-action endpoints for /profil: each one checks the session itself and validates input.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { getSession, requireUser } from "@/lib/auth";
import { decryptSecret } from "@/lib/auth/crypto";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { LOGIN_WINDOW_SEC, recordLoginAttempt } from "@/lib/auth/rate-limit";
import { revokeCurrentSession, revokeUserSessions } from "@/lib/auth/session";
import { verifyTotp } from "@/lib/auth/totp";
import type { ActionState } from "./form-state";
import { sessionRef } from "./sessions";

const MAX_FAILS = 5;
const done = (r: Omit<ActionState, "at">): ActionState => ({ ...r, at: Date.now() });

async function currentSession() {
  await requireUser(); // redirects unless fully authenticated
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** Re-auth throttle for /profil (wrong current password / MFA code), per user. */
async function tooManyFails(key: string): Promise<boolean> {
  const [{ fails }] = await sql<{ fails: number }[]>`
    select count(*)::int as fails from login_attempts
    where key = ${key} and not success and ts > now() - make_interval(secs => ${LOGIN_WINDOW_SEC})`;
  return fails >= MAX_FAILS;
}

const LOCKED = "Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit.";

const passwordSchema = z.object({
  current: z.string().min(1, "Masukkan kata sandi saat ini.").max(256),
  next: z.string().max(256),
  confirm: z.string().max(256),
});

export async function changePasswordAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const session = await currentSession();
  const user = session.user;
  const parsed = passwordSchema.safeParse({
    current: form.get("current"),
    next: form.get("next"),
    confirm: form.get("confirm"),
  });
  if (!parsed.success) return done({ error: parsed.error.issues[0]?.message });
  const { current, next, confirm } = parsed.data;

  const key = `pw:${user.id}`;
  if (await tooManyFails(key)) return done({ error: LOCKED });
  const [row] = await sql<{ passwordHash: string }[]>`select password_hash from users where id = ${user.id}`;
  if (!row || !(await verifyPassword(row.passwordHash, current))) {
    await recordLoginAttempt([key], false);
    await writeAudit({ actorId: user.id, action: "auth.password_change_failed" });
    return done({ error: "Kata sandi saat ini salah." });
  }
  const problem = passwordProblem(next, user.email);
  if (problem) return done({ error: problem });
  if (next !== confirm) return done({ error: "Konfirmasi kata sandi tidak sama." });
  if (next === current) return done({ error: "Kata sandi baru harus berbeda dari yang lama." });

  await sql`update users set password_hash = ${await hashPassword(next)}, password_changed_at = now(), updated_at = now()
            where id = ${user.id}`;
  await recordLoginAttempt([key], true);
  await revokeUserSessions(user.id, session.tokenHash);
  await writeAudit({ actorId: user.id, action: "auth.password_changed", targetType: "user", targetId: user.id });
  revalidatePath("/profil");
  return done({ ok: true, message: "Kata sandi diganti. Sesi di perangkat lain telah diakhiri." });
}

const mfaSchema = z.object({
  password: z.string().min(1, "Masukkan kata sandi.").max(256),
  code: z
    .string()
    .transform((s) => s.replace(/\s+/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "Kode harus 6 digit.")),
});

/**
 * Re-enrol MFA (new phone): proves password + current code, clears the TOTP secret and sends the
 * user to /setup-mfa with their current session kept. Other sessions are ended.
 */
export async function restartMfaAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const session = await currentSession();
  const user = session.user;
  const parsed = mfaSchema.safeParse({ password: form.get("password"), code: form.get("code") });
  if (!parsed.success) return done({ error: parsed.error.issues[0]?.message });

  const key = `mfa:${user.id}`; // same budget as the login MFA step
  if (await tooManyFails(key)) return done({ error: LOCKED });
  const [row] = await sql<{ passwordHash: string; totpSecret: string | null; totpLastStep: number | null }[]>`
    select password_hash, totp_secret, totp_last_step from users where id = ${user.id}`;
  const pwOk = !!row && (await verifyPassword(row.passwordHash, parsed.data.password));
  const code = pwOk && row.totpSecret ? await verifyTotp(decryptSecret(row.totpSecret), parsed.data.code, row.totpLastStep) : null;
  if (!pwOk || !code?.ok) {
    await recordLoginAttempt([key], false);
    await writeAudit({ actorId: user.id, action: "auth.mfa_failed", meta: { context: "profil" } });
    return done({ error: "Kata sandi atau kode MFA salah." });
  }

  await recordLoginAttempt([key], true);
  await sql`update users set mfa_enabled = false, totp_secret = null, totp_last_step = null, updated_at = now()
            where id = ${user.id}`;
  await revokeUserSessions(user.id, session.tokenHash);
  await writeAudit({ actorId: user.id, action: "user.mfa_reset", targetType: "user", targetId: user.id, meta: { self: true } });
  redirect("/setup-mfa?next=/profil");
}

export async function revokeSessionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const session = await currentSession();
  const ref = String(form.get("ref") ?? "");
  if (!/^[0-9a-f]{24}$/.test(ref)) return done({ error: "Sesi tidak valid." });
  if (ref === sessionRef(session.tokenHash)) return done({ error: "Ini sesi Anda sekarang. Gunakan Keluar." });

  const rows = await sql<{ tokenHash: string }[]>`select token_hash from sessions where user_id = ${session.user.id}`;
  const hit = rows.find((r) => sessionRef(r.tokenHash) === ref);
  if (!hit) return done({ error: "Sesi sudah berakhir." });
  await sql`delete from sessions where token_hash = ${hit.tokenHash} and user_id = ${session.user.id}`;
  await writeAudit({ actorId: session.user.id, action: "auth.session_revoked", targetType: "session", targetId: ref });
  revalidatePath("/profil");
  return done({ ok: true, message: "Sesi diakhiri." });
}

export async function logoutAllAction(): Promise<void> {
  const session = await currentSession();
  await writeAudit({ actorId: session.user.id, action: "auth.logout_all" });
  await revokeUserSessions(session.user.id);
  await revokeCurrentSession();
  redirect("/login");
}

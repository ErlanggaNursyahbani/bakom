"use server";

// Every export here is a public server action endpoint: only add functions that check the session themselves.

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sql } from "../db";
import { requestIp, writeAudit } from "../audit";
import { getSession } from "./index";
import { demoNoLogin } from "./demo";
import { checkMfaCode } from "./mfa";
import { safeNext } from "./redirect";
import { dummyPasswordHash, verifyPassword } from "./password";
import { MAX_FAILS_PER_EMAIL, MAX_FAILS_PER_IP, emailKey, ipKey, reserveAttempt, settleAttempt } from "./rate-limit";
import { createSession, revokeCurrentSession, rotateSession } from "./session";

/** A temporary password set by an admin stops working this long after it was set. */
const TEMP_PASSWORD_TTL_HOURS = 72;

export interface FormState {
  error?: string;
  /** Echoed back so the form keeps it after React resets the fields. */
  email?: string;
}

async function clientMeta() {
  const h = await headers();
  return { ip: await requestIp(), userAgent: h.get("user-agent") };
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(256),
  remember: z.literal("on").optional(),
});

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    email: form.get("email"),
    password: form.get("password"),
    remember: form.get("remember") ?? undefined,
  });
  if (!parsed.success) {
    return { error: "Masukkan email dan kata sandi yang valid.", email: String(form.get("email") ?? "").slice(0, 254) };
  }
  const { email, password } = parsed.data;
  const remember = parsed.data.remember === "on";
  const meta = await clientMeta();
  const ip = ipKey(meta.ip);
  const attempt = await reserveAttempt({ [emailKey(email)]: MAX_FAILS_PER_EMAIL, ...(ip ? { [ip]: MAX_FAILS_PER_IP } : {}) });

  if (!attempt) {
    await writeAudit({ actorId: null, action: "auth.locked", meta: { email }, ip: meta.ip });
    return { error: "Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.", email };
  }

  const [user] = await sql<{ id: string; passwordHash: string; active: boolean; mfaEnabled: boolean; tempExpired: boolean }[]>`
    select id, password_hash, active, mfa_enabled,
           must_change_password and password_changed_at < now() - make_interval(hours => ${TEMP_PASSWORD_TTL_HOURS}) as temp_expired
    from users where email = ${email}`;
  const ok = await verifyPassword(user?.passwordHash ?? (await dummyPasswordHash()), password);

  if (!user || !ok || !user.active || user.tempExpired) {
    await settleAttempt(attempt, false);
    const reason = !user ? "unknown_email" : !user.active ? "inactive" : !ok ? "bad_password" : "temp_password_expired";
    await writeAudit({ actorId: user?.id ?? null, action: "auth.login_failed", meta: { email, reason }, ip: meta.ip });
    if (reason === "temp_password_expired") {
      return { error: "Kata sandi sementara sudah kedaluwarsa (72 jam). Minta admin membuat yang baru.", email };
    }
    return { error: "Email atau kata sandi salah.", email };
  }

  await settleAttempt(attempt, true);
  // Demo mode (lib/auth/demo.ts): the password alone signs in, no MFA step.
  const demo = demoNoLogin();
  // "Ingat saya": the session (carried through the MFA step) gets the 30-day absolute limit; idle timeout stays.
  await createSession(user.id, demo, meta, remember);
  await writeAudit({
    actorId: user.id,
    action: "auth.login",
    meta: { stage: "password", ...(demo && { demo }), ...(remember && { remember }) },
    ip: meta.ip,
  });
  const next = safeNext(form.get("next"));
  if (demo) redirect(next);
  const q = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
  redirect(user.mfaEnabled ? `/login/mfa${q}` : `/setup-mfa${q}`);
}

const codeSchema = z
  .string()
  .transform((s) => s.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{6}$/));

/** MFA check for the login flow: shared budget and replay rules (`checkMfaCode`), plus audit. */
async function checkCode(userId: string, code: string, ip: string | null): Promise<"ok" | "bad" | "locked"> {
  const status = await checkMfaCode(userId, code);
  if (status === "bad") await writeAudit({ actorId: userId, action: "auth.mfa_failed", ip });
  if (status === "ok") await sql`update users set last_login_at = now() where id = ${userId}`;
  return status;
}

export async function verifyMfaAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.user.mfaEnabled) redirect("/setup-mfa");
  const code = codeSchema.safeParse(form.get("code"));
  if (!code.success) return { error: "Kode harus 6 digit." };
  const meta = await clientMeta();

  const status = await checkCode(session.user.id, code.data, meta.ip);
  if (status === "locked") {
    await revokeCurrentSession();
    redirect("/login?e=mfa_locked");
  }
  if (status === "bad") return { error: "Kode tidak valid atau sudah dipakai. Coba kode berikutnya." };

  await rotateSession(session, true, meta);
  await writeAudit({ actorId: session.user.id, action: "auth.mfa_verified", ip: meta.ip });
  redirect(safeNext(form.get("next")));
}

export async function confirmMfaSetupAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.mfaEnabled) redirect(session.mfaVerified ? "/" : "/login/mfa");
  const code = codeSchema.safeParse(form.get("code"));
  if (!code.success) return { error: "Kode harus 6 digit." };
  const meta = await clientMeta();

  const status = await checkCode(session.user.id, code.data, meta.ip);
  if (status === "locked") {
    await revokeCurrentSession();
    redirect("/login?e=mfa_locked");
  }
  if (status === "bad") return { error: "Kode tidak cocok. Pastikan jam ponsel sudah tepat lalu coba lagi." };

  await sql`update users set mfa_enabled = true, updated_at = now() where id = ${session.user.id}`;
  await rotateSession(session, true, meta);
  await writeAudit({ actorId: session.user.id, action: "auth.mfa_enrolled", ip: meta.ip });
  redirect(safeNext(form.get("next")));
}

export async function logoutAction(): Promise<void> {
  const session = await getSession();
  if (session) await writeAudit({ actorId: session.user.id, action: "auth.logout" });
  await revokeCurrentSession();
  redirect("/login");
}

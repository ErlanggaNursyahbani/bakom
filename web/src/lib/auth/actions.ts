"use server";

// Every export here is a public server action endpoint: only add functions that check the session themselves.

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { sql } from "../db";
import { requestIp, writeAudit } from "../audit";
import { decryptSecret } from "./crypto";
import { getSession } from "./index";
import { safeNext } from "./redirect";
import { dummyPasswordHash, verifyPassword } from "./password";
import { emailKey, ipKey, isLoginRateLimited, recordLoginAttempt } from "./rate-limit";
import { createSession, revokeCurrentSession, rotateSession } from "./session";
import { verifyTotp } from "./totp";

export interface FormState {
  error?: string;
  /** Echoed back so the form keeps it after React resets the fields. */
  email?: string;
}

const MAX_MFA_FAILS = 5;

async function clientMeta() {
  const h = await headers();
  return { ip: await requestIp(), userAgent: h.get("user-agent") };
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(256),
});

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) {
    return { error: "Masukkan email dan kata sandi yang valid.", email: String(form.get("email") ?? "").slice(0, 254) };
  }
  const { email, password } = parsed.data;
  const meta = await clientMeta();
  const keys = [emailKey(email), ipKey(meta.ip)].filter(Boolean) as string[];

  if (await isLoginRateLimited(email, meta.ip)) {
    await writeAudit({ actorId: null, action: "auth.locked", meta: { email }, ip: meta.ip });
    return { error: "Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.", email };
  }

  const [user] = await sql<{ id: string; passwordHash: string; active: boolean; mfaEnabled: boolean }[]>`
    select id, password_hash, active, mfa_enabled from users where email = ${email}`;
  const ok = await verifyPassword(user?.passwordHash ?? (await dummyPasswordHash()), password);

  if (!user || !ok || !user.active) {
    await recordLoginAttempt(keys, false);
    await writeAudit({
      actorId: user?.id ?? null,
      action: "auth.login_failed",
      meta: { email, reason: !user ? "unknown_email" : !user.active ? "inactive" : "bad_password" },
      ip: meta.ip,
    });
    return { error: "Email atau kata sandi salah.", email };
  }

  await recordLoginAttempt(keys, true);
  await createSession(user.id, false, meta);
  await writeAudit({ actorId: user.id, action: "auth.login", meta: { stage: "password" }, ip: meta.ip });
  const next = safeNext(form.get("next"));
  const q = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
  redirect(user.mfaEnabled ? `/login/mfa${q}` : `/setup-mfa${q}`);
}

const codeSchema = z
  .string()
  .transform((s) => s.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{6}$/));

/** Shared MFA check: rate-limited per user, replay-protected. */
async function checkCode(userId: string, code: string, ip: string | null): Promise<"ok" | "bad" | "locked"> {
  const key = `mfa:${userId}`;
  const [{ fails }] = await sql<{ fails: number }[]>`
    select count(*)::int as fails from login_attempts
    where key = ${key} and not success and ts > now() - interval '15 minutes'`;
  if (fails >= MAX_MFA_FAILS) return "locked";

  const [u] = await sql<{ totpSecret: string | null; totpLastStep: number | null }[]>`
    select totp_secret, totp_last_step from users where id = ${userId}`;
  if (!u?.totpSecret) return "bad";
  const result = await verifyTotp(decryptSecret(u.totpSecret), code, u.totpLastStep);
  if (!result.ok) {
    await recordLoginAttempt([key], false);
    await writeAudit({ actorId: userId, action: "auth.mfa_failed", ip });
    return "bad";
  }
  await recordLoginAttempt([key], true);
  await sql`update users set totp_last_step = ${result.step}, last_login_at = now(), updated_at = now()
            where id = ${userId}`;
  return "ok";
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

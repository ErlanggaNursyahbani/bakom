import "server-only";
import { sql } from "../db";
import { writeAudit } from "../audit";
import { demoNoLogin } from "./demo";
import { dummyPasswordHash, verifyPassword } from "./password";
import { MAX_FAILS_PER_EMAIL, MAX_FAILS_PER_IP, emailKey, ipKey, reserveAttempt, settleAttempt } from "./rate-limit";
import { createSession } from "./session";

/** A temporary password set by an admin stops working this long after it was set. */
const TEMP_PASSWORD_TTL_HOURS = 72;

export type PasswordLogin =
  { ok: true; demo: boolean; mfaEnabled: boolean } | { ok: false; reason: "locked" | "invalid" | "temp_password_expired" };

/**
 * The password step of every login (form action and /api/olr/login): rate limit, verify, audit, and on success the
 * session cookie. Demo mode (lib/auth/demo.ts) makes that session MFA-verified: the password alone signs in.
 */
export async function passwordLogin(
  email: string,
  password: string,
  remember: boolean,
  meta: { ip: string | null; userAgent: string | null },
): Promise<PasswordLogin> {
  const ip = ipKey(meta.ip);
  const attempt = await reserveAttempt({
    [emailKey(email)]: MAX_FAILS_PER_EMAIL,
    ...(ip ? { [ip]: MAX_FAILS_PER_IP } : {}),
  });

  if (!attempt) {
    await writeAudit({
      actorId: null,
      action: "auth.locked",
      meta: { email },
      ip: meta.ip,
    });
    return { ok: false, reason: "locked" };
  }

  const [user] = await sql<
    {
      id: string;
      passwordHash: string;
      active: boolean;
      mfaEnabled: boolean;
      tempExpired: boolean;
    }[]
  >`
    select id, password_hash, active, mfa_enabled,
           must_change_password and password_changed_at < now() - make_interval(hours => ${TEMP_PASSWORD_TTL_HOURS}) as temp_expired
    from users where email = ${email}`;
  const ok = await verifyPassword(user?.passwordHash ?? (await dummyPasswordHash()), password);

  if (!user || !ok || !user.active || user.tempExpired) {
    await settleAttempt(attempt, false);
    const reason = !user ? "unknown_email" : !user.active ? "inactive" : !ok ? "bad_password" : "temp_password_expired";
    await writeAudit({
      actorId: user?.id ?? null,
      action: "auth.login_failed",
      meta: { email, reason },
      ip: meta.ip,
    });
    return {
      ok: false,
      reason: reason === "temp_password_expired" ? reason : "invalid",
    };
  }

  await settleAttempt(attempt, true);
  const demo = demoNoLogin();
  // "Ingat saya": the session (carried through the MFA step) gets the 30-day absolute limit; idle timeout stays.
  await createSession(user.id, demo, meta, remember);
  await writeAudit({
    actorId: user.id,
    action: "auth.login",
    meta: {
      stage: "password",
      ...(demo && { demo }),
      ...(remember && { remember }),
    },
    ip: meta.ip,
  });
  return { ok: true, demo, mfaEnabled: user.mfaEnabled };
}

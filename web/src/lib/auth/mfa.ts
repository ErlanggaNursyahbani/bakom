import "server-only";
import { sql } from "../db";
import { decryptSecret, encryptSecret } from "./crypto";
import { reserveAttempt, settleAttempt } from "./rate-limit";
import { newTotpSecret, verifyTotp } from "./totp";

export const MAX_MFA_FAILS = 5;

/**
 * Verify a TOTP code and claim its time step in one conditional UPDATE, so the same code cannot
 * be accepted twice, not even by two concurrent requests.
 */
export async function claimTotpCode(userId: string, code: string): Promise<boolean> {
  const [u] = await sql<{ totpSecret: string | null; totpLastStep: number | null }[]>`
    select totp_secret, totp_last_step from users where id = ${userId}`;
  if (!u?.totpSecret) return false;
  const result = await verifyTotp(decryptSecret(u.totpSecret), code, u.totpLastStep);
  if (!result.ok) return false;
  const claimed = await sql`
    update users set totp_last_step = ${result.step}, updated_at = now()
    where id = ${userId} and (totp_last_step is null or totp_last_step < ${result.step})
    returning 1`;
  return claimed.length > 0;
}

/** MFA check shared by login, enrolment and step-up: one budget per user (`mfa:<id>`), replay-safe. */
export async function checkMfaCode(userId: string, code: string): Promise<"ok" | "bad" | "locked"> {
  const ids = await reserveAttempt({ [`mfa:${userId}`]: MAX_MFA_FAILS });
  if (!ids) return "locked";
  const ok = await claimTotpCode(userId, code);
  await settleAttempt(ids, ok);
  return ok ? "ok" : "bad";
}

/** Load (or lazily create) the pending TOTP secret for a user who has not enrolled yet. */
export async function ensurePendingTotpSecret(userId: string): Promise<string> {
  const [row] = await sql<{ totpSecret: string | null; mfaEnabled: boolean }[]>`
    select totp_secret, mfa_enabled from users where id = ${userId}`;
  if (!row || row.mfaEnabled) throw new Error("MFA sudah aktif untuk akun ini.");
  if (row.totpSecret) return decryptSecret(row.totpSecret);
  const secret = newTotpSecret();
  const updated = await sql`
    update users set totp_secret = ${encryptSecret(secret)}, totp_last_step = null, updated_at = now()
    where id = ${userId} and not mfa_enabled and totp_secret is null
    returning 1`;
  if (updated.length) return secret;
  return ensurePendingTotpSecret(userId); // a concurrent request won the race; use its secret

}

import "server-only";
import { sql } from "../db";
import { decryptSecret, encryptSecret } from "./crypto";
import { newTotpSecret } from "./totp";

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

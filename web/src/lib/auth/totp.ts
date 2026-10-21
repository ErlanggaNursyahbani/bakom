import { generateSecret, generateURI, verify } from "otplib";

export const TOTP_ISSUER = "Bakom COMINT";

export function newTotpSecret(): string {
  return generateSecret();
}

export function totpUri(secret: string, email: string): string {
  return generateURI({ issuer: TOTP_ISSUER, label: email, secret });
}

/**
 * Verify a 6-digit code with ±30 s tolerance. `lastStep` (users.totp_last_step)
 * rejects replays of an already-used code. Returns the accepted step on success.
 */
export async function verifyTotp(
  secret: string,
  code: string,
  lastStep: number | null,
): Promise<{ ok: true; step: number } | { ok: false }> {
  const token = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(token)) return { ok: false };
  try {
    const result = await verify({
      secret,
      token,
      epochTolerance: 30,
      ...(lastStep !== null ? { afterTimeStep: lastStep } : {}),
    });
    if (!result.valid || !("timeStep" in result)) return { ok: false };
    return { ok: true, step: result.timeStep };
  } catch {
    return { ok: false };
  }
}

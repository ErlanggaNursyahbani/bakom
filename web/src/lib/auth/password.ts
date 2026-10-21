import { hash, verify } from "@node-rs/argon2";
import { COMMON_PASSWORDS } from "./common-passwords";

/** argon2id with OWASP-recommended parameters (19 MiB, t=2, p=1). */
const ARGON_OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const PASSWORD_MIN_LENGTH = 12;

export function hashPassword(plain: string): Promise<string> {
  return hash(plain, ARGON_OPTS);
}

export async function verifyPassword(hashed: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashed, plain);
  } catch {
    return false;
  }
}

/** Words that make a password guessable here, whatever digits or symbols are added around them. */
const CONTEXT_WORDS = ["bakom", "comint", "komdigi", "kominfo", "indonesia", "password", "katasandi", "sandi", "admin", "qwerty"];

/**
 * ASVS 5.0 V6.2: length 12-256, no composition rules, rejected when it is a known breached/common
 * password (local list, no external call) or is only a context word (or the user's e-mail name)
 * padded with digits/symbols. Returns an Indonesian error message, or null when acceptable.
 */
export function passwordProblem(plain: string, email?: string): string | null {
  if (plain.length < PASSWORD_MIN_LENGTH) return `Kata sandi minimal ${PASSWORD_MIN_LENGTH} karakter.`;
  if (plain.length > 256) return "Kata sandi terlalu panjang.";
  const lower = plain.toLowerCase();
  const letters = lower.replace(/[^a-z]/g, "");
  const name = email?.split("@")[0]?.toLowerCase().replace(/[^a-z]/g, "");
  const words = name && name.length >= 3 ? [...CONTEXT_WORDS, name] : CONTEXT_WORDS;
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(lower) || words.includes(letters)) {
    return "Kata sandi ini terlalu umum atau mudah ditebak. Pilih frasa lain yang panjang.";
  }
  return null;
}

/** A precomputed hash used to keep timing constant when the email does not exist. */
let dummyHash: Promise<string> | null = null;
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword("timing-equalizer-not-a-real-password");
  return dummyHash;
}

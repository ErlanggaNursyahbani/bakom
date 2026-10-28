import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { env } from "../env";

/** AES-256-GCM for secrets at rest (TOTP). Format: "v1:<iv>:<tag>:<ciphertext>" (base64 parts). */
export function encryptSecret(plain: string, keyB64: string = env().TOTP_ENC_KEY): string {
  const key = Buffer.from(keyB64, "base64");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function decryptSecret(payload: string, keyB64: string = env().TOTP_ENC_KEY): string {
  const [v, iv, tag, ct] = payload.split(":");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Format secret terenkripsi tidak dikenal");
  // authTagLength pins the full 16-byte tag encryptSecret writes, so a truncated tag is rejected.
  const decipher = createDecipheriv("aes-256-gcm", Buffer.from(keyB64, "base64"), Buffer.from(iv, "base64"), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64")), decipher.final()]).toString("utf8");
}

/** 256-bit random session token (base64url) — this goes in the cookie, never in the DB. */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the DB stores: HMAC-SHA256(SESSION_SECRET, token) hex. */
export function hashSessionToken(token: string, secret: string = env().SESSION_SECRET): string {
  return createHmac("sha256", secret).update(token).digest("hex");
}

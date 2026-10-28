import { generate } from "otplib";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, hashSessionToken, newSessionToken } from "@/lib/auth/crypto";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { newTotpSecret, totpUri, verifyTotp } from "@/lib/auth/totp";

describe("passwords", () => {
  it("hashes with argon2id and verifies", async () => {
    const h = await hashPassword("Correct-Horse-9");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(h, "Correct-Horse-9")).toBe(true);
    expect(await verifyPassword(h, "wrong")).toBe(false);
    expect(await verifyPassword("not-a-hash", "x")).toBe(false);
  });

  it("enforces length without composition rules (ASVS 5.0 V6.2)", () => {
    expect(passwordProblem("short")).not.toBeNull();
    expect(passwordProblem("a".repeat(257))).not.toBeNull();
    expect(passwordProblem("Long-enough-pass1")).toBeNull();
    expect(passwordProblem("kopi tubruk di pagi hari")).toBeNull(); // lowercase passphrase is fine
  });

  it("rejects breached/common and context passwords", () => {
    expect(passwordProblem("qwerty123456")).not.toBeNull(); // on the local breached list
    expect(passwordProblem("1Q2W3E4R5T6Y")).not.toBeNull(); // case-insensitive
    expect(passwordProblem("aaaaaaaaaaaaaa")).not.toBeNull();
    expect(passwordProblem("Bakom2026!!!!")).not.toBeNull();
    expect(passwordProblem("Rahmawati.2026#", "rahmawati@bakom.go.id")).not.toBeNull();
    expect(passwordProblem("Rahmawati.2026#")).toBeNull();
  });
});

describe("secrets at rest", () => {
  it("round-trips AES-GCM and uses a fresh IV each time", () => {
    const a = encryptSecret("JBSWY3DPEHPK3PXP");
    const b = encryptSecret("JBSWY3DPEHPK3PXP");
    expect(a).not.toBe(b);
    expect(a).not.toContain("JBSWY3DPEHPK3PXP");
    expect(decryptSecret(a)).toBe("JBSWY3DPEHPK3PXP");
  });

  it("rejects tampered ciphertext", () => {
    const [v, iv, tag, ct] = encryptSecret("secret").split(":");
    const flipped = Buffer.from(ct, "base64");
    flipped[0] ^= 1;
    expect(() => decryptSecret([v, iv, tag, flipped.toString("base64")].join(":"))).toThrow();
  });

  it("rejects a truncated auth tag", () => {
    const [v, iv, tag, ct] = encryptSecret("secret").split(":");
    const short = Buffer.from(tag, "base64").subarray(0, 4).toString("base64");
    expect(() => decryptSecret([v, iv, short, ct].join(":"))).toThrow();
  });
});

describe("session tokens", () => {
  it("are random and only their HMAC is stored", () => {
    const t = newSessionToken();
    expect(t).not.toBe(newSessionToken());
    expect(hashSessionToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(t)).toBe(hashSessionToken(t));
    expect(hashSessionToken(t, "other-secret-0123456789abcdef0123456789")).not.toBe(hashSessionToken(t));
  });
});

describe("TOTP", () => {
  it("accepts the current code once and rejects its replay", async () => {
    const secret = newTotpSecret();
    const code = await generate({ secret });
    const first = await verifyTotp(secret, code, null);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect((await verifyTotp(secret, code, first.step)).ok).toBe(false);
  });

  it("rejects malformed and wrong codes", async () => {
    const secret = newTotpSecret();
    expect((await verifyTotp(secret, "12345", null)).ok).toBe(false);
    expect((await verifyTotp(secret, "abcdef", null)).ok).toBe(false);
    const code = await generate({ secret });
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0");
    expect((await verifyTotp(secret, wrong, null)).ok).toBe(false);
  });

  it("builds an otpauth URI with the issuer", () => {
    expect(totpUri("JBSWY3DPEHPK3PXP", "a@b.test")).toMatch(/^otpauth:\/\/totp\/.*issuer=Bakom/);
  });
});

describe("safeNext (post-login redirect)", async () => {
  const { safeNext } = await import("@/lib/auth/redirect");
  it("keeps same-site paths with query", () => {
    expect(safeNext("/isu?d=2026-10-20")).toBe("/isu?d=2026-10-20");
  });
  it("blocks open redirects and login loops", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "https://evil.com", "/login/mfa", "", null]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});

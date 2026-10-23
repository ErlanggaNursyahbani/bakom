import { randomUUID } from "node:crypto";
import { generate } from "otplib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";

// The auth modules use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");
const { reserveAttempt, settleAttempt } = await import("@/lib/auth/rate-limit");
const { claimTotpCode, checkMfaCode } = await import("@/lib/auth/mfa");
const { encryptSecret } = await import("@/lib/auth/crypto");
const { newTotpSecret } = await import("@/lib/auth/totp");
const { sql } = await import("@/lib/db");

const tag = randomUUID().slice(0, 8);
const secret = newTotpSecret();
let userId = "";

beforeAll(async () => {
  const [u] = await sql<{ id: string }[]>`
    insert into users (email, name, role, password_hash, totp_secret, mfa_enabled)
    values (${`race-${tag}@bakom.test`}, 'Uji Balapan', 'viewer', 'x', ${encryptSecret(secret)}, true) returning id`;
  userId = u.id;
});

afterAll(async () => {
  await sql`delete from login_attempts where key like ${`%${tag}%`} or key = ${`mfa:${userId}`}`;
  await sql`update users set active = false where id = ${userId}`;
  await sql.end();
});

describe("brute-force budgets and TOTP replay under concurrency (bakom_test)", () => {
  it("a burst of 20 parallel attempts never gets more than the budget of 5", async () => {
    const key = `pw:race-${tag}`;
    const burst = (await Promise.all(Array.from({ length: 20 }, () => reserveAttempt({ [key]: 5 })))).filter(Boolean).length;
    expect(burst).toBeGreaterThan(0);
    expect(burst).toBeLessThanOrEqual(5); // under contention it errs on the safe side
    let later = 0;
    while (await reserveAttempt({ [key]: 5 })) later++;
    expect(burst + later).toBe(5); // refused attempts leave no row, so the window total is exactly 5
  });

  it("a settled success doesn't count against the budget", async () => {
    const key = `pw:ok-${tag}`;
    for (let i = 0; i < 6; i++) await settleAttempt((await reserveAttempt({ [key]: 5 }))!, true);
    expect(await reserveAttempt({ [key]: 5 })).not.toBeNull();
  });

  it("the same TOTP code is accepted once, even by concurrent requests", async () => {
    const code = await generate({ secret });
    const results = await Promise.all([claimTotpCode(userId, code), claimTotpCode(userId, code), claimTotpCode(userId, code)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await claimTotpCode(userId, code)).toBe(false);
  });

  it("parallel wrong MFA codes get at most 5 guesses per window", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => checkMfaCode(userId, "000000")));
    let bad = results.filter((r) => r === "bad").length;
    expect(bad).toBeLessThanOrEqual(5);
    while ((await checkMfaCode(userId, "000000")) === "bad") bad++;
    expect(bad).toBe(5);
  });
});

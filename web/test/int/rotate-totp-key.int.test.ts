import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";
import { rotateTotpKey } from "../../scripts/rotate-totp-key-core";
import { decryptSecret, encryptSecret } from "@/lib/auth/crypto";
import { createSql } from "@/lib/db-core";

const sql = createSql(requireEnv("TEST_DATABASE_URL"), { max: 2 });
afterAll(() => sql.end());

const key = () => randomBytes(32).toString("base64");

describe("rotateTotpKey (bakom_test)", () => {
  it("re-encrypts every secret, is re-runnable, and refuses a wrong old key", async () => {
    const [oldKey, newKey] = [key(), key()];
    // rotateTotpKey reads every user, and other rows use the real key: set them aside, restore in `finally`.
    const before = await sql<{ id: string; totpSecret: string }[]>`select id, totp_secret from users where totp_secret is not null`;
    const email = `rotasi-${Date.now()}@bakom.test`;
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, name, password_hash, totp_secret) values (${email}, 'Rotasi', 'x', ${encryptSecret("JBSWY3DPEHPK3PXP", oldKey)})
      returning id`;
    try {
      await sql`update users set totp_secret = null where id <> ${u.id}`;
      await expect(rotateTotpKey(sql, key(), newKey)).rejects.toThrow(/tidak bisa dibuka/);
      expect(await rotateTotpKey(sql, oldKey, newKey)).toEqual({ rotated: 1, skipped: 0 });
      expect(await rotateTotpKey(sql, oldKey, newKey)).toEqual({ rotated: 0, skipped: 1 });
      const [row] = await sql<{ totpSecret: string }[]>`select totp_secret from users where id = ${u.id}`;
      expect(decryptSecret(row.totpSecret, newKey)).toBe("JBSWY3DPEHPK3PXP");
    } finally {
      for (const b of before) await sql`update users set totp_secret = ${b.totpSecret} where id = ${b.id}`;
      await sql`delete from users where id = ${u.id}`;
    }
  });
});

import { appendAudit } from "../src/lib/audit-core";
import { decryptSecret, encryptSecret } from "../src/lib/auth/crypto";
import type { Sql } from "../src/lib/db-core";

/**
 * Re-encrypt every users.totp_secret from `oldKey` to `newKey` (both base64, 32 bytes) in one transaction.
 * Re-runnable: rows already readable with the new key are skipped. A row readable with neither key aborts
 * everything, so a wrong old key never leaves the table half-rotated.
 */
export async function rotateTotpKey(sql: Sql, oldKey: string, newKey: string): Promise<{ rotated: number; skipped: number }> {
  for (const k of [oldKey, newKey]) if (Buffer.from(k, "base64").length !== 32) throw new Error("Kunci TOTP harus 32 byte (base64)");
  if (oldKey === newKey) throw new Error("Kunci lama dan baru sama");
  const result = (await sql.begin(async (tx) => {
    const rows = await tx<{ id: string; totpSecret: string }[]>`
      select id, totp_secret from users where totp_secret is not null order by id for update`;
    let rotated = 0;
    for (const row of rows) {
      const plain = tryDecrypt(row.totpSecret, oldKey);
      if (plain === null) {
        if (tryDecrypt(row.totpSecret, newKey) !== null) continue;
        throw new Error(`totp_secret pengguna ${row.id} tidak bisa dibuka dengan kunci lama maupun baru; tidak ada yang diubah`);
      }
      await tx`update users set totp_secret = ${encryptSecret(plain, newKey)}, updated_at = now() where id = ${row.id}`;
      rotated++;
    }
    return { rotated, skipped: rows.length - rotated };
  })) as { rotated: number; skipped: number };
  await appendAudit(sql, { actorId: null, action: "system.totp_key_rotated", meta: result });
  return result;
}

function tryDecrypt(payload: string, key: string): string | null {
  try {
    return decryptSecret(payload, key);
  } catch {
    return null;
  }
}

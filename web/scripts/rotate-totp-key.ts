/**
 * TOTP_ENC_KEY rotation: re-encrypts users.totp_secret so nobody has to re-enrol MFA.
 *   TOTP_ENC_KEY_OLD=<current key> TOTP_ENC_KEY=<new key> npm run totp:rotate-key [-- --test]
 * Order: stop web -> run this -> put the new key in the env file -> start web (deploy/README.md §8).
 */
import { requireEnv } from "./env";
import { createSql } from "../src/lib/db-core";
import { rotateTotpKey } from "./rotate-totp-key-core";

const url = process.argv.includes("--test") ? requireEnv("TEST_DATABASE_URL") : requireEnv("DATABASE_URL");
const sql = createSql(url, { max: 1 });

try {
  const { rotated, skipped } = await rotateTotpKey(sql, requireEnv("TOTP_ENC_KEY_OLD"), requireEnv("TOTP_ENC_KEY"));
  console.log(`${rotated} rahasia TOTP dienkripsi ulang, ${skipped} sudah memakai kunci baru.`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end();
}

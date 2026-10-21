/**
 * Dev/QA helper: print the current TOTP code for a user (never the secret).
 * Waits for a time step newer than users.totp_last_step so the code is not a replay.
 * Usage: npx tsx scripts/totp-code.ts <email>   (refuses to run when NODE_ENV=production)
 */
import { generate } from "otplib";
import { requireEnv } from "./env";
import { createSql } from "../src/lib/db-core";
import { decryptSecret } from "../src/lib/auth/crypto";

const STEP_SECONDS = 30;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") throw new Error("totp-code is a dev-only helper");
  const email = process.argv[2];
  if (!email) throw new Error("usage: tsx scripts/totp-code.ts <email>");
  const encKey = requireEnv("TOTP_ENC_KEY");
  const sql = createSql(requireEnv("DATABASE_URL"));
  try {
    const [u] = await sql<{ totpSecret: string | null; totpLastStep: number | null }[]>`
      select totp_secret, totp_last_step from users where email = ${email}`;
    if (!u?.totpSecret) throw new Error(`no TOTP secret for ${email}`);
    const secret = decryptSecret(u.totpSecret, encKey);
    const last = u.totpLastStep ?? -1;
    while (Math.floor(Date.now() / 1000 / STEP_SECONDS) <= last) {
      await new Promise((r) => setTimeout(r, 1000));
    }
    // Avoid handing out a code that expires within 3 s.
    if (STEP_SECONDS - (Math.floor(Date.now() / 1000) % STEP_SECONDS) < 3) {
      await new Promise((r) => setTimeout(r, 3500));
    }
    process.stdout.write(`${await generate({ secret })}\n`);
  } finally {
    await sql.end();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

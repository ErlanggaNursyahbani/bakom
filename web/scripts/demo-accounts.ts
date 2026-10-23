/**
 * Demo login accounts (demo mode, lib/auth/demo.ts): admin@test.com (Super Admin) and user@test.com (Viewer), both with
 * BAKOM_DEMO_PASSWORD. Idempotent. Skips the password policy on purpose: throwaway test logins, asked for in chat.
 * Usage: npm run db:demo-accounts   (DATABASE_URL)
 */
import { requireEnv } from "./env";
import { createSql } from "../src/lib/db-core";
import { appendAudit } from "../src/lib/audit-core";
import { hashPassword } from "../src/lib/auth/password";

const ACCOUNTS = [
  { email: "admin@test.com", name: "Admin Demo", role: "super_admin" },
  { email: "user@test.com", name: "User Demo", role: "viewer" },
] as const;

async function main() {
  const sql = createSql(requireEnv("DATABASE_URL"), { max: 1 });
  try {
    const hash = await hashPassword(requireEnv("BAKOM_DEMO_PASSWORD"));
    for (const a of ACCOUNTS) {
      const [row] = await sql<{ id: string }[]>`
        insert into users (email, name, role, password_hash)
        values (${a.email}, ${a.name}, ${a.role}, ${hash})
        on conflict (email) do update
          set password_hash = excluded.password_hash, role = excluded.role, active = true,
              must_change_password = false, password_changed_at = now()
        returning id`;
      await appendAudit(sql, {
        actorId: null,
        action: "user.create",
        targetType: "user",
        targetId: row.id,
        meta: { email: a.email, role: a.role, via: "demo-accounts" },
      });
    }
    console.log(`akun demo siap: ${ACCOUNTS.map((a) => a.email).join(", ")}`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});

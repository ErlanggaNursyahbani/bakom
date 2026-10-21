import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { hash } from "@node-rs/argon2";
import { expect, test as setup } from "@playwright/test";
import { S } from "./selectors";
import { enterCode, freshTotp, readSetupSecret, submitPassword } from "./lib/auth";
import { sql } from "./lib/db";
import { e2eDatabaseUrl, WEB_DIR } from "./lib/env";
import { cleanupE2eUsers } from "./lib/cleanup";
import { ROLES, saveRun, storageFile, type RoleKey, type RunState, type RunUser } from "./lib/run";

// Same parameters as web/src/lib/auth/password.ts (argon2id, OWASP).
const ARGON_OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const EMPTY_STATE = JSON.stringify({ cookies: [], origins: [] });

setup.setTimeout(180_000);

setup("seed test users and enroll MFA", async ({ browser }) => {
  // 1. Schema + edition data in the test DB (web's own idempotent scripts, pointed at the e2e DB).
  const env = { ...process.env, TEST_DATABASE_URL: e2eDatabaseUrl() };
  execFileSync("npx", ["tsx", "scripts/migrate.ts", "--test"], { cwd: WEB_DIR, env, stdio: "pipe" });
  const [{ n: editions }] = await sql<{ n: number }[]>`select count(*)::int as n from editions`;
  if (editions === 0 && !process.env.E2E_SKIP_SEED) {
    execFileSync("npx", ["tsx", "scripts/seed.ts", "--test"], { cwd: WEB_DIR, env, stdio: "pipe" });
  }

  // 2. Fresh users for this run (leftovers from a crashed run are deactivated first).
  await cleanupE2eUsers();
  await sql`delete from login_attempts where key like 'ip:%127.0.0.1' or key = 'ip:::1'`; // per-IP throttle
  const runId = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
  const users = {} as Record<RoleKey, RunUser>;
  for (const [key, { role }] of Object.entries(ROLES) as [RoleKey, (typeof ROLES)[RoleKey]][]) {
    const email = `e2e-${runId}-${key}@bakom.test`;
    const password = `E2e!${randomBytes(12).toString("base64url")}9a`;
    const [row] = await sql<{ id: string }[]>`
      insert into users (email, name, role, password_hash)
      values (${email}, ${`E2E ${key}`}, ${role}, ${await hash(password, ARGON_OPTS)}) returning id`;
    users[key] = { id: row.id, email, password, role };
  }

  const [fe] = await sql<{ value: unknown }[]>`select value from settings where key = 'four_eyes'`;
  const state: RunState = { runId, ready: true, users, fourEyesBefore: fe?.value };
  saveRun(state);
  for (const key of Object.keys(ROLES) as RoleKey[]) writeFileSync(storageFile(key), EMPTY_STATE);

  // 3. 4-eyes on for the brief flow (teardown restores the value saved above).
  await sql.begin(async (tx) => {
    const [s] = await tx<{ version: number }[]>`
      update settings set value = '{"enabled": true}', version = version + 1, updated_at = now()
      where key = 'four_eyes' returning version`;
    await tx`insert into settings_history (key, version, value) values ('four_eyes', ${s.version}, '{"enabled": true}')`;
  });

  // 4. Enroll MFA through the real UI, capture each secret, save the session.
  for (const key of Object.keys(ROLES) as RoleKey[]) {
    if (!ROLES[key].enrolled) continue;
    const context = await browser.newContext();
    const page = await context.newPage();
    const user = users[key];
    await submitPassword(page, user.email, user.password);
    const rejected = page.getByRole("alert").filter({ hasText: S.login.badCredentials });
    const setupHeading = page.getByRole("heading", { name: S.mfa.setupHeading });
    await expect(rejected.or(setupHeading)).toBeVisible();
    if (await rejected.isVisible()) {
      saveRun({
        ...state,
        ready: false,
        reason: "server menolak login user e2e — server tidak memakai database e2e (jalankan server dengan DATABASE_URL = TEST_DATABASE_URL)",
      });
      await context.close();
      setup.skip(true, "server under test is not using the e2e database");
      return;
    }
    users[key] = { ...user, secret: await readSetupSecret(page) };
    saveRun(state);
    await enterCode(page, await freshTotp(users[key]), S.mfa.enable);
    await expect(page).toHaveURL((url) => !/^\/(login|setup-mfa)/.test(url.pathname));
    await context.storageState({ path: storageFile(key) });
    await context.close();
  }
  saveRun(state);
});

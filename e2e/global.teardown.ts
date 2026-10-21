import { test as teardown } from "@playwright/test";
import { sql } from "./lib/db";
import { cleanupE2eUsers } from "./lib/cleanup";
import { loadRun } from "./lib/run";

teardown("deactivate test users and restore settings", async () => {
  await cleanupE2eUsers();
  const before = loadRun()?.fourEyesBefore;
  if (before !== undefined) {
    await sql.begin(async (tx) => {
      const [s] = await tx<{ version: number }[]>`
        update settings set value = ${tx.json(before as never)}, version = version + 1, updated_at = now()
        where key = 'four_eyes' returning version`;
      await tx`insert into settings_history (key, version, value) values ('four_eyes', ${s.version}, ${tx.json(before as never)})`;
    });
  }
  await sql.end();
});

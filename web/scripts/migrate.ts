import path from "node:path";
import { REPO_DIR, requireEnv } from "./env";
import { createSql } from "../src/lib/db-core";
import { migrate } from "./migrate-core";

const url = process.argv.includes("--test") ? requireEnv("TEST_DATABASE_URL") : requireEnv("DATABASE_URL");
const sql = createSql(url, { max: 1 });

try {
  const done = await migrate(sql, path.join(REPO_DIR, "db", "migrations"), (m) => console.log(m));
  console.log(done.length ? `${done.length} migrasi diterapkan.` : "Skema sudah terbaru.");
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end();
}

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";

export const E2E_DIR = fileURLToPath(new URL("..", import.meta.url));
export const WEB_DIR = fileURLToPath(new URL("../../web/", import.meta.url));
export const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3800";

/**
 * The database the suite seeds. Defaults to TEST_DATABASE_URL from web/.env.local (only that key is read).
 * The server under test must use the same database (DATABASE_URL=<this>), otherwise authenticated specs skip.
 * Refuses anything whose name does not end in `_test`, so the suite can never write test users into bakom_dev.
 */
export function e2eDatabaseUrl(): string {
  const url = process.env.E2E_DATABASE_URL ?? parse(readFileSync(`${WEB_DIR}.env.local`)).TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL belum diisi di web/.env.local (atau set E2E_DATABASE_URL)");
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith("_test")) throw new Error(`E2E menolak database '${name}': nama harus berakhiran _test`);
  return url;
}

import { config } from "dotenv";
import path from "node:path";

/** Load web/.env.local then web/.env for CLI scripts (Next loads them itself for the app). */
export const WEB_DIR = path.resolve(import.meta.dirname, "..");
export const REPO_DIR = path.resolve(WEB_DIR, "..");
config({ path: path.join(WEB_DIR, ".env.local"), quiet: true });
config({ path: path.join(WEB_DIR, ".env"), quiet: true });

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} belum diisi (web/.env.local)`);
  return v;
}

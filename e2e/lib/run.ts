import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "@playwright/test";
import { E2E_DIR } from "./env";

/** Users the setup project creates fresh for every run. `enrolled` users get MFA + a saved session in setup. */
export const ROLES = {
  admin: { role: "admin", enrolled: true },
  editor: { role: "user", enrolled: true }, // "user A": drafts, edits, submits
  reviewer: { role: "user", enrolled: true }, // "user B": approves (4-eyes)
  session: { role: "user", enrolled: true }, // login/logout/cookie checks (own sessions, no interference)
  fresh: { role: "user", enrolled: false }, // first-login MFA enrollment
} as const;
export type RoleKey = keyof typeof ROLES;

export interface RunUser {
  id: string;
  email: string;
  password: string;
  role: "admin" | "user";
  /** Base32 TOTP secret, captured from /setup-mfa during enrollment. */
  secret?: string;
}

export interface RunState {
  runId: string;
  /** false when the server under test does not use the e2e database (authenticated specs then skip). */
  ready: boolean;
  reason?: string;
  users: Record<RoleKey, RunUser>;
  /** four_eyes value before the run, restored by teardown. */
  fourEyesBefore?: unknown;
}

export const AUTH_DIR = `${E2E_DIR}.auth/`;
const RUN_FILE = `${AUTH_DIR}run.json`;
export const storageFile = (role: RoleKey) => `${AUTH_DIR}${role}.json`;

export function saveRun(state: RunState): void {
  mkdirSync(AUTH_DIR, { recursive: true });
  writeFileSync(RUN_FILE, JSON.stringify(state, null, 2), { mode: 0o600 });
}

export function loadRun(): RunState | null {
  return existsSync(RUN_FILE) ? (JSON.parse(readFileSync(RUN_FILE, "utf8")) as RunState) : null;
}

/** Use in authenticated specs: skips (with the reason) when setup could not log in against the e2e database. */
export function requireReadyRun(): RunState {
  const run = loadRun();
  test.skip(!run?.ready, `blocked: ${run?.reason ?? "setup belum berjalan"}`);
  return run!;
}

/** Run the describe block as `role` (storage state saved by setup). */
export function useRole(role: RoleKey): void {
  test.use({ storageState: storageFile(role) });
  test.beforeEach(() => {
    requireReadyRun();
  });
}

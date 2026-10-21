import { expect, test, type Page } from "@playwright/test";
import { generate } from "otplib";
import { S } from "../selectors";
import { sql } from "./db";
import type { RunUser } from "./run";

const PERIOD = 30;
/** The server verifies with ±30 s tolerance, so a code for the next step is already accepted. */
const TOLERANCE = 30;

/**
 * A TOTP code the server will accept now. The server rejects any step <= users.totp_last_step
 * (replay protection), so pick the first unused step and wait only if it is not yet inside the window.
 */
export async function freshTotp(user: RunUser): Promise<string> {
  if (!user.secret) throw new Error(`${user.email} belum punya secret TOTP`);
  const [row] = await sql<{ last: string | null }[]>`select totp_last_step as last from users where id = ${user.id}`;
  const last = row?.last === null || row?.last === undefined ? null : Number(row.last);
  const now = Date.now() / 1000;
  let step = Math.floor(now / PERIOD);
  if (last !== null && step <= last) step = last + 1;
  const waitMs = (step * PERIOD - TOLERANCE - now) * 1000;
  if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs + 250));
  return generate({ secret: user.secret, epoch: step * PERIOD });
}

export async function submitPassword(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel(S.login.email, { exact: true }).fill(email);
  await page.getByLabel(S.login.password, { exact: true }).fill(password);
  await page.getByRole("button", { name: S.login.submit, exact: true }).click();
}

/** Base32 secret shown under the QR code on /setup-mfa (grouped in fours). */
export async function readSetupSecret(page: Page): Promise<string> {
  const text = await page.getByText(S.mfa.manualKeyHint).locator("xpath=following-sibling::p[1]").innerText();
  return text.replace(/\s+/g, "");
}

export async function enterCode(page: Page, code: string, button: string): Promise<void> {
  await page.getByLabel(S.mfa.code).fill(code);
  await page.getByRole("button", { name: button, exact: true }).click();
}

/** Full login for an enrolled user: password -> /login/mfa -> code -> app. */
export async function login(page: Page, user: RunUser): Promise<void> {
  await submitPassword(page, user.email, user.password);
  await expect(page).toHaveURL(/\/login\/mfa/);
  await enterCode(page, await freshTotp(user), S.mfa.verify);
  await expect(page).not.toHaveURL(/\/login/);
}

/** Skip the current test as "pending" while the page is still the foundation placeholder. */
export async function skipIfPlaceholder(page: Page, what: string): Promise<void> {
  const isPlaceholder = (await page.getByText(S.placeholder, { exact: true }).count()) > 0;
  test.skip(isPlaceholder, `pending: ${what} belum dibangun`);
}

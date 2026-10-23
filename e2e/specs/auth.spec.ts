import { expect, test } from "@playwright/test";
import { S } from "../selectors";
import { enterCode, freshTotp, login, readSetupSecret, submitPassword } from "../lib/auth";
import { sql } from "../lib/db";
import { requireReadyRun, useRole } from "../lib/run";

const ADMIN_ROUTES = ["/admin/pengguna", "/admin/log", "/admin/kesehatan", "/admin/pengaturan"];
const SESSION_COOKIE = /^(__Host-)?bakom_session$/;

test.describe("unauthenticated", () => {
  for (const path of ["/", "/isu", "/laporan", "/admin/pengguna", "/profil"]) {
    test(`${path} redirects to /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL((url) => url.pathname === "/login");
      if (path !== "/") expect(new URL(page.url()).searchParams.get("next")).toBe(path);
      await expect(page.getByRole("heading", { name: S.login.submit, exact: true })).toBeVisible();
    });
  }

  test("API answers 401 instead of redirecting", async ({ request }) => {
    const res = await request.get("/api/laporan/00000000-0000-0000-0000-000000000000/pdf", { maxRedirects: 0 });
    expect(res.status()).toBe(401);
  });
});

test.describe("login", () => {
  test("wrong password is rejected without revealing which field was wrong", async ({ page }) => {
    const { users } = requireReadyRun();
    await submitPassword(page, users.session.email, `${users.session.password}x`);
    await expect(page.getByRole("alert").filter({ hasText: S.login.badCredentials })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    expect((await page.context().cookies()).some((c) => SESSION_COOKIE.test(c.name))).toBe(false);
  });

  test("MFA is mandatory: first login enrolls, later logins verify", async ({ page }) => {
    const run = requireReadyRun();
    const fresh = run.users.fresh;

    // Password alone lands on enrollment; the app stays locked until MFA is set up.
    await submitPassword(page, fresh.email, fresh.password);
    await expect(page.getByRole("heading", { name: S.mfa.setupHeading })).toBeVisible();
    await page.goto("/isu");
    await expect(page).toHaveURL(/\/setup-mfa/);

    const secret = await readSetupSecret(page);
    expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
    await enterCode(page, "000000", S.mfa.enable);
    await expect(page.getByRole("alert").filter({ hasText: S.mfa.badCode })).toBeVisible();

    const enrolled = { ...fresh, secret };
    await enterCode(page, await freshTotp(enrolled), S.mfa.enable);
    await expect(page).toHaveURL((url) => url.pathname === "/");

    // Second login: password -> /login/mfa; the app is unreachable until the code is verified.
    await page.context().clearCookies();
    await submitPassword(page, fresh.email, fresh.password);
    await expect(page.getByRole("heading", { name: S.mfa.verifyHeading })).toBeVisible();
    await page.goto("/");
    await expect(page).toHaveURL(/\/login\/mfa/);
    await enterCode(page, await freshTotp(enrolled), S.mfa.verify);
    await expect(page).toHaveURL((url) => url.pathname === "/");
  });

  test("session cookie is httpOnly + SameSite=Lax (+ Secure on https)", async ({ page, baseURL }) => {
    const { users } = requireReadyRun();
    await login(page, users.session);
    const cookie = (await page.context().cookies()).find((c) => SESSION_COOKIE.test(c.name));
    expect(cookie, "session cookie").toBeDefined();
    expect(cookie!.httpOnly).toBe(true);
    expect(cookie!.sameSite).toBe("Lax");
    expect(cookie!.path).toBe("/");
    if (baseURL?.startsWith("https:")) {
      expect(cookie!.secure).toBe(true);
      expect(cookie!.name).toBe("__Host-bakom_session");
    }
  });

  test("logout revokes the session server-side", async ({ page }) => {
    const { users } = requireReadyRun();
    await login(page, users.session);
    const before = (await page.context().cookies()).find((c) => SESSION_COOKIE.test(c.name))!;

    await page.getByRole("button", { name: S.shell.accountMenu }).click();
    await page.getByRole("button", { name: S.shell.logout }).click();
    await expect(page).toHaveURL(/\/login/);

    // Replaying the old cookie must not get back in.
    await page.context().addCookies([before]);
    await page.goto("/isu");
    await expect(page).toHaveURL(/\/login/);
    const [{ n }] = await sql<{ n: number }[]>`
      select count(*)::int as n from audit_log where action = 'auth.logout' and actor_id = ${users.session.id}`;
    expect(n).toBeGreaterThan(0);
  });
});

test.describe("non-admin", () => {
  useRole("editor");
  for (const path of ADMIN_ROUTES) {
    test(`${path} is a 404 for an Analyst`, async ({ page }) => {
      const res = await page.goto(path);
      expect(res?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: S.notFound })).toBeVisible();
    });
  }
});

import { expect, test, type Locator, type Page } from "@playwright/test";
import { S } from "../selectors";
import { skipIfPlaceholder } from "../lib/auth";
import { auditCount, sql } from "../lib/db";
import { requireReadyRun, useRole } from "../lib/run";

test.describe.configure({ mode: "serial" });
useRole("admin");

const newEmail = `e2e-${Date.now().toString(36)}-created@bakom.test`;
let newUserId = "";

const userRow = (page: Page, email: string): Locator => page.getByRole("main").getByRole("row").filter({ hasText: email });

async function userState(id: string): Promise<{ active: boolean; role: string }> {
  const [u] = await sql<{ active: boolean; role: string }[]>`select active, role from users where id = ${id}`;
  return u;
}

/** Click, then confirm in a dialog if one opens; `settled` tells when no dialog is coming. */
/** Clicks `target`, then confirms in the dialog it opens (if any). Works from inside the user drawer. */
async function clickAndConfirm(page: Page, target: Locator, settled: () => Promise<boolean>) {
  const dialogs = page.getByRole("dialog");
  const before = await dialogs.count();
  await target.click();
  await expect.poll(async () => (await dialogs.count()) > before || (await settled())).toBe(true);
  if ((await dialogs.count()) > before) await dialogs.last().getByRole("button", { name: S.admin.confirm }).last().click();
}

/** User actions live in a drawer opened from the row (?item=). */
async function openUserDrawer(page: Page, email: string): Promise<Locator> {
  await userRow(page, email).click();
  const drawer = page.getByRole("dialog").filter({ hasText: email });
  await expect(drawer).toBeVisible();
  return drawer;
}

async function openUsers(page: Page) {
  await page.goto("/admin/pengguna");
  await skipIfPlaceholder(page, "/admin/pengguna");
}

test("admin creates a user", async ({ page }) => {
  const { users } = requireReadyRun();
  await openUsers(page);
  await page.getByRole("button", { name: S.admin.addUser }).click();
  const form = page.getByRole("dialog").or(page.getByRole("main")).last();
  await form.getByLabel(S.admin.name).fill("E2E Dibuat Admin");
  await form.getByLabel(S.admin.email).fill(newEmail);
  const password = form.getByLabel(S.admin.password);
  if ((await password.count()) > 0) await password.first().fill(`E2e!${Date.now()}Aa`);
  await form.getByRole("button", { name: S.admin.saveUser }).last().click();

  await expect(userRow(page, newEmail)).toBeVisible();
  const [u] = await sql<{ id: string; active: boolean }[]>`select id, active from users where email = ${newEmail}`;
  expect(u?.active).toBe(true);
  newUserId = u.id;
  await expect.poll(() => auditCount("user.create", newUserId, users.admin.id)).toBe(1);
});

test("admin deactivates that user", async ({ page }) => {
  test.skip(!newUserId, "needs the user from the previous step");
  const { users } = requireReadyRun();
  await openUsers(page);
  const target = (await openUserDrawer(page, newEmail)).getByRole("button", { name: S.admin.deactivate });
  await clickAndConfirm(page, target, async () => !(await userState(newUserId)).active);
  await expect.poll(async () => (await userState(newUserId)).active).toBe(false);
  await expect.poll(() => auditCount("user.deactivate", newUserId, users.admin.id)).toBe(1);
});

test("admin cannot deactivate themself", async ({ page }) => {
  const { users } = requireReadyRun();
  await openUsers(page);
  const own = (await openUserDrawer(page, users.admin.email)).getByRole("button", { name: S.admin.deactivate });
  if ((await own.count()) > 0 && (await own.isEnabled())) {
    const refused = page.getByRole("alert");
    await clickAndConfirm(page, own, () => refused.first().isVisible());
    await expect(refused.first()).toBeVisible();
  }
  expect((await userState(users.admin.id)).active).toBe(true);
});

test("the last active Super Admin cannot be demoted", async ({ page }) => {
  const { users } = requireReadyRun();
  await openUsers(page);
  // Make the e2e Super Admin the only active one for this test; restore the others afterwards.
  const others = await sql<{ id: string }[]>`
    update users set active = false where role = 'super_admin' and active and id <> ${users.admin.id} returning id`;
  try {
    await page.reload();
    const scope = await openUserDrawer(page, users.admin.email);
    const role = scope.getByLabel(S.admin.role);
    if ((await role.count()) > 0 && (await role.first().isEnabled())) {
      await role.first().selectOption("viewer");
      const save = scope.getByRole("button", { name: S.admin.saveUser });
      if ((await save.count()) > 0) await clickAndConfirm(page, save.last(), () => page.getByRole("alert").first().isVisible());
      await expect(page.getByRole("alert").first()).toBeVisible();
    }
    expect((await userState(users.admin.id)).role).toBe("super_admin");
  } finally {
    if (others.length) await sql`update users set active = true where id in ${sql(others.map((o) => o.id))}`;
  }
});

test("audit log shows the actions and the chain verifies", async ({ page }) => {
  test.skip(!newUserId, "needs the user from the first step");
  await page.goto("/admin/log");
  await skipIfPlaceholder(page, "/admin/log");
  const main = page.getByRole("main");
  // Scope to the table: the filter <select> also contains these labels as (hidden) options.
  const table = main.getByRole("table");
  await expect(table.getByText(S.audit.action["user.create"]).first()).toBeVisible();
  await expect(table.getByText(S.audit.action["user.deactivate"]).first()).toBeVisible();

  const verify = page.getByRole("button", { name: S.audit.verifyChain });
  if ((await verify.count()) === 0) {
    await page.goto("/admin/kesehatan"); // contract §6: verifyAuditChain() is shown on /admin/kesehatan
    await skipIfPlaceholder(page, "/admin/kesehatan");
  } else {
    await verify.first().click();
  }
  await expect(page.getByRole("main").getByText(S.audit.chainOk).first()).toBeVisible();
});

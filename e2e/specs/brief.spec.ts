import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { S } from "../selectors";
import { skipIfPlaceholder } from "../lib/auth";
import { auditCount, briefStatus, latestEdition, sql } from "../lib/db";
import { requireReadyRun, storageFile, type RoleKey } from "../lib/run";

// One brief walks draft -> in_review -> published across two users, so the steps run in order.
test.describe.configure({ mode: "serial" });

let briefId = "";
const marker = `Catatan uji E2E ${Date.now()}`;

const contexts: BrowserContext[] = [];
async function pageAs(browser: Browser, role: RoleKey): Promise<Page> {
  const context = await browser.newContext({ storageState: storageFile(role) });
  contexts.push(context);
  return context.newPage();
}
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map((c) => c.close()));
});

/** Click a button and, if it opens a confirmation dialog, confirm it. */
async function clickAndConfirm(page: Page, name: RegExp, confirm: RegExp, settled: () => Promise<boolean>) {
  await page.getByRole("main").getByRole("button", { name }).first().click();
  const dialog = page.getByRole("dialog");
  await expect.poll(async () => (await dialog.isVisible()) || (await settled())).toBe(true);
  if (await dialog.isVisible()) await dialog.getByRole("button", { name: confirm }).click();
}

test.beforeEach(() => {
  requireReadyRun();
  test.skip(!briefId && test.info().title !== "user A creates a draft from the edition", "needs the draft from step 1");
});

test("user A creates a draft from the edition", async ({ browser }) => {
  const { users } = requireReadyRun();
  const edition = await latestEdition();
  test.skip(!edition, "blocked: test DB has no edition");
  const page = await pageAs(browser, "editor");
  await page.goto(`/laporan?d=${edition}`);
  await skipIfPlaceholder(page, "/laporan");

  await page.getByRole("main").getByRole("button", { name: S.brief.createFromEdition }).first().click();
  await expect(page).toHaveURL(/\/laporan\/[0-9a-f-]{36}$/);
  briefId = new URL(page.url()).pathname.split("/").pop()!;

  const [row] = await sql<{ status: string; created_by: string }[]>`select status, created_by from briefs where id = ${briefId}`;
  expect(row).toEqual({ status: "draft", created_by: users.editor.id });
  await expect.poll(() => auditCount("brief.create", briefId, users.editor.id)).toBe(1);
});

test("user A edits a section", async ({ browser }) => {
  const { users } = requireReadyRun();
  const page = await pageAs(browser, "editor");
  await page.goto(`/laporan/${briefId}`);
  await skipIfPlaceholder(page, "/laporan/[id]");

  const editor = page.getByRole("main").getByRole("textbox").first();
  await editor.fill(marker);
  await page.getByRole("main").getByRole("button", { name: S.brief.save }).first().click();

  await expect
    .poll(async () => {
      const [v] = await sql<{ content: string }[]>`
        select content::text from brief_versions where brief_id = ${briefId} order by version desc limit 1`;
      return v?.content.includes(marker) ?? false;
    })
    .toBe(true);
  await expect.poll(() => auditCount("brief.edit", briefId, users.editor.id)).toBeGreaterThan(0);
});

test("user A submits for review", async ({ browser }) => {
  const { users } = requireReadyRun();
  const page = await pageAs(browser, "editor");
  await page.goto(`/laporan/${briefId}`);
  await clickAndConfirm(page, S.brief.submit, S.brief.confirm, async () => (await briefStatus(briefId))?.status === "in_review");
  await expect.poll(async () => (await briefStatus(briefId))?.status).toBe("in_review");
  await expect.poll(() => auditCount("brief.submit", briefId, users.editor.id)).toBe(1);
});

test("4-eyes: user A cannot approve their own draft", async ({ browser }) => {
  const page = await pageAs(browser, "editor");
  await page.goto(`/laporan/${briefId}`);
  const approve = page.getByRole("main").getByRole("button", { name: S.brief.approve });
  if ((await approve.count()) > 0 && (await approve.first().isEnabled())) {
    const refused = page.getByRole("alert").filter({ hasText: S.brief.fourEyesError });
    await clickAndConfirm(page, S.brief.approve, S.brief.confirm, () => refused.isVisible());
    await expect(refused).toBeVisible();
  }
  const status = await briefStatus(briefId);
  expect(status).toEqual({ status: "in_review", approvedBy: null });
});

test("user B approves -> published is read-only", async ({ browser }) => {
  const { users } = requireReadyRun();
  const page = await pageAs(browser, "reviewer");
  await page.goto(`/laporan/${briefId}`);

  const approved = async () => {
    const s = await briefStatus(briefId);
    return s?.status === "published" || s?.approvedBy === users.reviewer.id;
  };
  await clickAndConfirm(page, S.brief.approve, S.brief.confirm, approved);
  await expect.poll(approved).toBe(true);
  if ((await briefStatus(briefId))?.status !== "published") {
    await page.reload();
    await clickAndConfirm(page, S.brief.publish, S.brief.confirm, async () => (await briefStatus(briefId))?.status === "published");
  }
  await expect.poll(async () => (await briefStatus(briefId))?.status).toBe("published");
  await expect.poll(() => auditCount("brief.approve", briefId, users.reviewer.id)).toBe(1);

  await page.reload();
  const main = page.getByRole("main");
  await expect(main.getByText(S.brief.publishedChip, { exact: true }).first()).toBeVisible();
  await expect(main.getByRole("textbox")).toHaveCount(0);
  for (const name of [S.brief.save, S.brief.submit, S.brief.approve]) {
    await expect(main.getByRole("button", { name })).toHaveCount(0);
  }
});

test("PDF download returns application/pdf and is audited", async ({ browser }) => {
  const { users } = requireReadyRun();
  const page = await pageAs(browser, "reviewer");
  const res = await page.request.get(`/api/laporan/${briefId}/pdf`);
  test.skip(res.status() === 501, "pending: /api/laporan/[id]/pdf belum dibangun");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/pdf");
  expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");
  await expect.poll(() => auditCount("brief.download", briefId, users.reviewer.id)).toBeGreaterThan(0);
});

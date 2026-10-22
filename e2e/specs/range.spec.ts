import { expect, test, type Page } from "@playwright/test";
import { skipIfPlaceholder } from "../lib/auth";
import { auditCount, latestEdition, sql } from "../lib/db";
import { requireReadyRun, useRole } from "../lib/run";

/**
 * Top-bar date chooser (CONTRACT "Date range"): Hari ini stays the default, presets and a custom range go into
 * the URL, and /laporan drafts a period report from the range.
 */
test.describe.configure({ mode: "serial" });
useRole("editor");

const dayBefore = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

let latest = "";
let older = ""; // a pipeline edition two days before the latest, added for the custom range when the DB has none
let added = false;

test.beforeAll(async () => {
  latest = (await latestEdition()) ?? "";
  if (!latest) return;
  older = dayBefore(latest, 2);
  const rows = await sql`
    insert into editions (date, provenance) values (${older}, ${sql.json({ pipeline: { e2e: true } })})
    on conflict (date) do nothing returning date`;
  added = rows.length > 0;
});

test.afterAll(async () => {
  if (added) await sql`delete from editions where date = ${older} and provenance -> 'pipeline' ->> 'e2e' = 'true'`;
});

test.beforeEach(() => {
  requireReadyRun();
  test.skip(!latest, "blocked: test DB has no edition");
});

/** The visible top-bar trigger (opens the chooser; the arrows beside it don't). */
const trigger = (page: Page) => page.locator('button[aria-haspopup="dialog"]').filter({ hasText: /\d{4}/, visible: true });

async function openChooser(page: Page) {
  await trigger(page).click();
  const dialog = page.getByRole("dialog", { name: "Pilih tanggal atau rentang" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("Hari ini is the default: no param, latest edition", async ({ page }) => {
  await page.goto("/");
  await skipIfPlaceholder(page, "/");
  await expect(trigger(page)).toHaveAccessibleName(new RegExp(`^Edisi \\S+, ${Number(latest.slice(8))} `));
  await expect(trigger(page)).toContainText("Terbaru");
  const dialog = await openChooser(page);
  await expect(dialog.getByRole("button", { name: "Hari ini" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Hari ini" }).click();
  await expect(page).toHaveURL((u) => u.pathname === "/" && u.search === "");
});

test("preset 7 hari puts ?r=7d in the URL and the trigger label", async ({ page }) => {
  await page.goto("/");
  const dialog = await openChooser(page);
  await dialog.getByRole("button", { name: "7 hari" }).click();
  await expect(page).toHaveURL((u) => u.searchParams.get("r") === "7d" && !u.searchParams.has("d"));
  await expect(trigger(page)).toHaveAccessibleName(/^Periode 7 hari · /);
  await expect(page.getByText(/dari 7 hari/).first()).toBeVisible();

  // The sidebar keeps the range across menus.
  await page.getByRole("navigation").getByRole("link", { name: "Isu", exact: true }).first().click();
  await expect(page).toHaveURL((u) => u.pathname === "/isu" && u.searchParams.get("r") === "7d");
  await expect(trigger(page)).toHaveAccessibleName(/^Periode 7 hari · /);
});

test("custom range: start and end picked in the calendar", async ({ page }) => {
  await page.goto("/");
  const dialog = await openChooser(page);
  await dialog.getByRole("button", { name: "Rentang" }).click();
  await expect(dialog.getByText("Pilih tanggal awal rentang")).toBeVisible();
  await dialog.locator(`[role="gridcell"][data-date="${older}"]`).click();
  await dialog.locator(`[role="gridcell"][data-date="${latest}"]`).click();
  await expect(page).toHaveURL((u) => u.searchParams.get("from") === older && u.searchParams.get("to") === latest);
  await expect(trigger(page)).toHaveAccessibleName(/^Periode 3 hari · /);
  // Coverage is stated, never filled: the day between has no edition unless the DB already had one.
  await expect(page.getByText(/dari 3 hari/).first()).toBeVisible();
});

test("period report: /laporan in 7 hari creates a draft", async ({ page }) => {
  const { users } = requireReadyRun();
  await page.goto("/laporan?r=7d");
  await skipIfPlaceholder(page, "/laporan");
  await page.getByRole("main").getByRole("button", { name: "Buat laporan periode" }).click();
  await expect(page).toHaveURL(/\/laporan\/[0-9a-f-]{36}$/);
  const id = new URL(page.url()).pathname.split("/").pop()!;

  const [row] = await sql<{ kind: string; status: string; title: string; created_by: string; period: { to: string; preset: string } }[]>`
    select kind, status, title, created_by, provenance -> 'period' as period from briefs where id = ${id}`;
  expect(row).toMatchObject({ kind: "period", status: "draft", created_by: users.editor.id, period: { to: latest, preset: "7d" } });
  expect(row.title).toMatch(/^Laporan 7 hari · /);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(row.title);
  await expect(page.getByText(/Data tersedia \d+ dari 7 hari/).first()).toBeVisible();
  await expect.poll(() => auditCount("brief.create", id, users.editor.id)).toBe(1);
});

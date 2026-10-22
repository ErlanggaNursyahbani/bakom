import { expect, test } from "@playwright/test";
import { S } from "../selectors";
import { APP_ROUTES, RANGE_ROUTES, resolveRoute, VIEWPORTS } from "../lib/routes";
import { useRole } from "../lib/run";

/** Load `url`, collecting console errors + uncaught exceptions, then check for horizontal overflow. */
async function renderCheck(page: import("@playwright/test").Page, url: string) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));

  const res = await page.goto(url, { waitUntil: "networkidle" });
  expect(res?.status(), `HTTP status of ${url}`).toBeLessThan(400);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "horizontal overflow (px)").toBeLessThanOrEqual(0);
  expect(errors, "console errors").toEqual([]);
  if ((await page.getByText(S.placeholder, { exact: true }).count()) > 0) {
    test.info().annotations.push({ type: "placeholder", description: `${url} masih placeholder` });
  }
}

for (const viewport of VIEWPORTS) {
  test.describe(`smoke @${viewport.width}`, () => {
    test.use({ viewport });

    test("/login", async ({ page }) => {
      await renderCheck(page, "/login");
    });

    test.describe("signed in (admin)", () => {
      useRole("admin");
      for (const route of APP_ROUTES) {
        test(route, async ({ page }) => {
          const url = await resolveRoute(route);
          test.skip(!url, `blocked: test DB has no row for ${route}`);
          await renderCheck(page, url!);
        });
      }
      // Range mode (top-bar chooser on "7 hari"): period pages render without errors or overflow too.
      for (const route of RANGE_ROUTES) {
        test(`${route}?r=7d`, async ({ page }) => {
          const url = await resolveRoute(route);
          test.skip(!url, `blocked: test DB has no row for ${route}`);
          await renderCheck(page, `${url}?r=7d`);
        });
      }
    });
  });
}

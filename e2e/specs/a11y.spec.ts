import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { useRole } from "../lib/run";

const MAIN_ROUTES = [
  "/",
  "/presiden",
  "/isu",
  "/kl",
  "/media",
  "/program",
  "/laporan",
  "/panduan",
  "/profil",
  "/admin/pengguna",
  "/admin/log",
  "/admin/kesehatan",
  "/admin/pengaturan",
  // Range mode (top-bar chooser on "7 hari")
  "/?r=7d",
  "/isu?r=7d",
  "/kl?r=7d",
  "/media?r=7d",
  "/program?r=7d",
  "/laporan?r=7d",
];

/** Fail on serious/critical WCAG 2.x A/AA violations; the message lists rule, impact and first targets. */
async function expectNoSeriousViolations(page: Page, url: string) {
  await page.goto(url, { waitUntil: "networkidle" });
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const blocking = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.impact} ${v.id}: ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(blocking, `axe on ${url}`).toEqual([]);
}

test("a11y /login", async ({ page }) => {
  await expectNoSeriousViolations(page, "/login");
});

test.describe("a11y signed in (admin)", () => {
  useRole("admin");
  for (const url of MAIN_ROUTES) {
    test(`a11y ${url}`, async ({ page }) => {
      await expectNoSeriousViolations(page, url);
    });
  }
});

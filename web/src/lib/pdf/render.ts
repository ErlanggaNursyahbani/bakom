import "server-only";
import { chromium, type LaunchOptions } from "playwright-core";

/**
 * Renders an app page to PDF with the system Chrome (playwright-core, no browser download).
 * BAKOM_CHROME_PATH = explicit executable; else BAKOM_CHROME_CHANNEL (default "chrome").
 */

const MAX_CONCURRENT = 2;
let active = 0;
const waiting: (() => void)[] = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

function launchOptions(): LaunchOptions {
  const executablePath = process.env.BAKOM_CHROME_PATH;
  return executablePath ? { executablePath, headless: true } : { channel: process.env.BAKOM_CHROME_CHANNEL || "chrome", headless: true };
}

export interface RenderPdfInput {
  /** Absolute URL of the print page. */
  url: string;
  /** Cookies to send to that origin (the downloader's session). */
  cookies: { name: string; value: string }[];
  footerHtml: string;
}

export async function renderPdf({ url, cookies, footerHtml }: RenderPdfInput): Promise<Uint8Array> {
  const target = new URL(url);
  return withSlot(async () => {
    const browser = await chromium.launch(launchOptions());
    try {
      // No JS needed: the print page is fully server-rendered.
      // The session goes in a Cookie header, not addCookies(): Chrome refuses to store a Secure
      // __Host- cookie for a plain-http origin (next start on localhost). The route guard below
      // means the header only ever reaches the app itself.
      const context = await browser.newContext({
        javaScriptEnabled: false,
        extraHTTPHeaders: cookies.length ? { Cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") } : {},
      });
      // The headless browser may only talk to the app itself.
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === target.origin ? route.continue() : route.abort("blockedbyclient"),
      );
      const page = await context.newPage();
      const res = await page.goto(url, { waitUntil: "load", timeout: 60_000 });
      if (!res?.ok()) throw new Error(`Halaman cetak gagal dimuat (HTTP ${res?.status() ?? "-"})`);
      if (new URL(page.url()).pathname !== target.pathname) throw new Error(`Halaman cetak dialihkan ke ${new URL(page.url()).pathname}`);
      await page.emulateMedia({ media: "print" });
      const pdf = await page.pdf({
        format: "A4",
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: "<span></span>",
        footerTemplate: footerHtml,
        margin: { top: "14mm", bottom: "24mm", left: "16mm", right: "16mm" },
      });
      return new Uint8Array(pdf);
    } finally {
      await browser.close();
    }
  });
}

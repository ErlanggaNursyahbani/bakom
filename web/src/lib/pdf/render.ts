import "server-only";
import { chromium, type Browser } from "playwright-core";

/**
 * Renders an app page to PDF (playwright-core, no browser download).
 * Production: PDF_BROWSER_WS_ENDPOINT = the pdf-renderer container's Playwright server (deploy/docker/pdf.Dockerfile,
 * same Playwright version as playwright-core here). Dev: launches the system Chrome (BAKOM_CHROME_PATH or channel "chrome").
 */

const MAX_CONCURRENT = 2;
/** Renders take up to ~90 s, so a longer queue would only hold requests until they time out. */
const MAX_WAITING = 4;
let active = 0;
const waiting: (() => void)[] = [];

/** Thrown when every render slot and queue place is taken; the route answers "try again shortly". */
export class PdfBusyError extends Error {
  constructor() {
    super("Antrean PDF penuh");
  }
}

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) {
    if (waiting.length >= MAX_WAITING) throw new PdfBusyError();
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

function openBrowser(): Promise<Browser> {
  const ws = process.env.PDF_BROWSER_WS_ENDPOINT;
  if (ws) return chromium.connect(ws, { timeout: 30_000 });
  const executablePath = process.env.BAKOM_CHROME_PATH;
  return chromium.launch(executablePath ? { executablePath, headless: true } : { channel: "chrome", headless: true });
}

export interface RenderPdfInput {
  /** Absolute URL of the print page. */
  url: string;
  /** Extra request headers (the short-lived print token); only ever sent to the print page's origin. */
  headers: Record<string, string>;
  footerHtml: string;
}

export async function renderPdf({ url, headers, footerHtml }: RenderPdfInput): Promise<Uint8Array> {
  const target = new URL(url);
  return withSlot(async () => {
    const browser = await openBrowser();
    try {
      // No JS needed: the print page is fully server-rendered. No session cookie either: the renderer
      // reaches the app over plain http, so it authenticates with the print token header instead.
      const context = await browser.newContext({ javaScriptEnabled: false, extraHTTPHeaders: headers });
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

/** PDF of a self-contained HTML document (no scripts, no network: every request is blocked). */
export async function renderHtmlPdf({ html, footerHtml }: { html: string; footerHtml: string }): Promise<Uint8Array> {
  return withSlot(async () => {
    const browser = await openBrowser();
    try {
      const context = await browser.newContext({ javaScriptEnabled: false });
      await context.route("**/*", (route) => route.abort("blockedbyclient"));
      const page = await context.newPage();
      await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
      await page.emulateMedia({ media: "print" });
      const pdf = await page.pdf({
        format: "A4",
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: "<span></span>",
        footerTemplate: footerHtml,
        margin: { top: "14mm", bottom: "24mm", left: "14mm", right: "14mm" },
      });
      return new Uint8Array(pdf);
    } finally {
      await browser.close();
    }
  });
}

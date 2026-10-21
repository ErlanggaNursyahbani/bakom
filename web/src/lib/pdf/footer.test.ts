import { describe, expect, it } from "vitest";
import { escapeHtml, footerTemplate } from "./footer";

describe("footerTemplate", () => {
  const html = footerTemplate({
    product: "Daily Brief",
    dataAsOf: "20 Okt 2026, 07.30 WIB",
    email: "a<b>@bakom.test",
    downloadedAt: "21 Okt 2026, 08.00 WIB",
    downloadId: "dl-1",
  });

  it("has the Bakom footer line with Chrome page counters", () => {
    expect(html).toContain('BAKOM RI · Kedeputian I · Daily Brief · Halaman <span class="pageNumber"></span> dari <span class="totalPages"></span> · Data per 20 Okt 2026, 07.30 WIB');
  });

  it("carries the per-download watermark and escapes values", () => {
    expect(html).toContain("Diunduh oleh a&lt;b&gt;@bakom.test · 21 Okt 2026, 08.00 WIB · ID dl-1");
    expect(html).not.toContain("<b>");
  });

  it("escapeHtml", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});

import { describe, expect, it } from "vitest";
import { briefHtml, downloadName, escapeHtml, markdownToHtml } from "./html";

describe("markdownToHtml", () => {
  it("escapes raw HTML and keeps only allowed link schemes", () => {
    const html = markdownToHtml('<script>alert(1)</script> **tebal** [x](javascript:alert(1)) [y](https://bakom.go.id/"a)');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong>tebal</strong>");
    expect(html).not.toContain('href="javascript');
  });

  it("renders tables with numeric columns right-aligned", () => {
    const html = markdownToHtml("| Isu | VM |\n|---|---:|\n| Demo | 83,3 |");
    expect(html).toContain('<th scope="col" class="r">VM</th>');
    expect(html).toContain('<td class="r">83,3</td>');
  });
});

describe("briefHtml", () => {
  it("is one self-contained document with the escaped title, sections, draft note and download mark", () => {
    const html = briefHtml({
      title: 'Flash <Report> "uji"',
      product: "Flash Report",
      dateline: "Edisi Senin, 19 Oktober 2026",
      classification: null,
      draftNote: "DRAF — belum diajukan",
      sections: [{ heading: "Ringkasan", body_md: "Isi **penting**" }],
      mark: "Diunduh a@b.test · ID 1",
      logo: "data:image/png;base64,AAAA",
    });
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain(`<title>${escapeHtml('Flash <Report> "uji"')}</title>`);
    expect(html).toContain("<h2>Ringkasan</h2>");
    expect(html).toContain("DRAF — belum diajukan");
    expect(html).toContain("Diunduh a@b.test · ID 1");
    expect(html).not.toMatch(/<script|<link|src="http/);
  });
});

describe("downloadName", () => {
  it("slugs the title and keeps ranges readable", () => {
    expect(downloadName("Laporan 7 hari · 16–22 Okt 2026", 2, "pdf")).toBe("Laporan-7-hari-16-22-Okt-2026-v2.pdf");
    expect(downloadName("«»", 1, "html")).toBe("brief-v1.html");
  });
});

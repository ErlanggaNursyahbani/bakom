import { describe, expect, it } from "vitest";
import { inlineText, isNumericCell, mdEscape, parseInline, parseMarkdown, safeHref } from "./markdown";

describe("parseInline", () => {
  it("parses bold, italic and code", () => {
    expect(parseInline("**Intinya:** naik _tajam_ `x`")).toEqual([
      { type: "strong", children: [{ type: "text", value: "Intinya:" }] },
      { type: "text", value: " naik " },
      { type: "em", children: [{ type: "text", value: "tajam" }] },
      { type: "text", value: " " },
      { type: "code", value: "x" },
    ]);
  });

  it("leaves intraword underscores and lone asterisks alone", () => {
    expect(inlineText(parseInline("snake_case_name dan 2 * 3"))).toBe("snake_case_name dan 2 * 3");
    expect(parseInline("snake_case_name")).toEqual([{ type: "text", value: "snake_case_name" }]);
  });

  it("honours backslash escapes", () => {
    expect(parseInline("\\*bukan tebal\\*")).toEqual([{ type: "text", value: "*bukan tebal*" }]);
  });

  it("keeps raw HTML as plain text", () => {
    expect(parseInline("<script>alert(1)</script>")).toEqual([{ type: "text", value: "<script>alert(1)</script>" }]);
  });

  it("renders only safe links; unsafe schemes become text", () => {
    expect(parseInline("[BPS](https://bps.go.id)")).toEqual([
      { type: "link", href: "https://bps.go.id", children: [{ type: "text", value: "BPS" }] },
    ]);
    expect(parseInline("[klik](javascript:alert(1))")).toEqual([{ type: "text", value: "klik" }]);
    expect(parseInline("[x](data:text/html,hi)")).toEqual([{ type: "text", value: "x" }]);
  });

  it("turns soft newlines into spaces and two trailing spaces into a break", () => {
    expect(parseInline("a\nb")).toEqual([{ type: "text", value: "a b" }]);
    expect(parseInline("a  \nb")).toEqual([{ type: "text", value: "a" }, { type: "br" }, { type: "text", value: "b" }]);
  });
});

describe("safeHref", () => {
  it.each([
    ["https://a.id/x", "https://a.id/x"],
    ["mailto:humas@bakom.go.id", "mailto:humas@bakom.go.id"],
    ["/isu/mbg", "/isu/mbg"],
    ["//evil.com", null],
    ["JaVaScRiPt:alert(1)", null],
    ["vbscript:x", null],
    ["https://a.id/\u0000", null],
  ])("%s → %s", (input, out) => expect(safeHref(input)).toBe(out));
});

describe("parseMarkdown", () => {
  it("parses headings, lists and paragraphs", () => {
    const blocks = parseMarkdown("### Temuan kunci\n1. **Satu** — a\n2. Dua\n\nParagraf\nlanjut.");
    expect(blocks.map((b) => b.type)).toEqual(["heading", "list", "paragraph"]);
    const list = blocks[1];
    expect(list.type === "list" && list.ordered && list.items.length).toBe(2);
    expect(blocks[2].type === "paragraph" && inlineText(blocks[2].children)).toBe("Paragraf lanjut.");
  });

  it("keeps the start number of an ordered list", () => {
    const [b] = parseMarkdown("3. tiga\n4. empat");
    expect(b.type === "list" && b.start).toBe(3);
  });

  it("nests indented lists", () => {
    const [b] = parseMarkdown("- induk\n  - anak\n- kedua");
    expect(b.type).toBe("list");
    if (b.type !== "list") return;
    expect(b.items).toHaveLength(2);
    expect(b.items[0].map((x) => x.type)).toEqual(["paragraph", "list"]);
  });

  it("parses GFM tables with alignment and escaped pipes", () => {
    const [t] = parseMarkdown("| Isu | Porsi |\n|---|---:|\n| IHSG \\| MSCI | 19,3% |\n| MBG | 8,0% |");
    expect(t.type).toBe("table");
    if (t.type !== "table") return;
    expect(t.align).toEqual([null, "right"]);
    expect(t.rows).toHaveLength(2);
    expect(inlineText(t.rows[0][0])).toBe("IHSG | MSCI");
  });

  it("parses blockquotes, rules and fenced code", () => {
    const blocks = parseMarkdown("> kutip\n\n---\n\n```\n<b>x</b>\n```");
    expect(blocks.map((b) => b.type)).toEqual(["blockquote", "hr", "code"]);
    expect(blocks[2].type === "code" && blocks[2].value).toBe("<b>x</b>");
  });

  it("stays fast on adversarial input (no quadratic scans)", () => {
    for (const evil of ["*a ".repeat(16000), "_a ".repeat(16000), "**a ".repeat(12000), "[".repeat(50000)]) {
      const t = performance.now();
      parseMarkdown(evil);
      expect(performance.now() - t).toBeLessThan(2000); // quadratic was 2–10 s
    }
  });

  it("parses whitespace-padded lines in linear time (ReDoS)", () => {
    const sp = " ".repeat(49_990);
    const evil = [
      "# a" + sp + "x", // heading regex was cubic
      "a" + sp + "x  \nb", // hard-break check
      "a|b\n" + sp + "x", // table delimiter row
      "|-" + sp + "x",
      "- - -" + sp + "x",
    ];
    for (const s of evil) {
      const t = performance.now();
      parseMarkdown(s);
      expect(performance.now() - t).toBeLessThan(50);
    }
  });

  it("strips closing hashes from headings and keeps inner ones", () => {
    const text = (src: string) => {
      const b = parseMarkdown(src)[0];
      return b.type === "heading" ? b.children.map((n) => (n.type === "text" ? n.value : "")).join("") : null;
    };
    expect(text("## Judul ##  ")).toBe("Judul");
    expect(text("# C# dan F#")).toBe("C# dan F#");
    expect(text("#   Isu   ")).toBe("Isu");
    expect(text("#Bukan judul")).toBeNull();
  });

  it("handles empty input and pathological nesting without throwing", () => {
    expect(parseMarkdown("")).toEqual([]);
    expect(() => parseMarkdown(">".repeat(500) + " x\n" + "*".repeat(2000))).not.toThrow();
  });
});

describe("helpers", () => {
  it("mdEscape neutralises markdown and table syntax", () => {
    const s = mdEscape("a*b_c|d [e](f) <g>\nh");
    expect(inlineText(parseInline(s))).toBe("a*b_c|d [e](f) <g> h");
  });

  it("isNumericCell", () => {
    expect(isNumericCell("19,3%")).toBe(true);
    expect(isNumericCell("18.460")).toBe(true);
    expect(isNumericCell("Rp3.923 T")).toBe(true);
    expect(isNumericCell("IHSG")).toBe(false);
    expect(isNumericCell("")).toBe(false);
  });
});

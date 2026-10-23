/**
 * Self-contained HTML download of a brief (the old COMINT "HTML" button): one file, inline CSS, the lockup as a
 * data URI, no script. Built from the same safe Markdown AST as the page (lib/reports/markdown.ts); every text node
 * and attribute is escaped, links keep the parser's scheme allow-list. Pure, unit-tested.
 */
import { inlineText, isNumericCell, parseMarkdown, type Block, type Inline } from "./markdown";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]);

function inline(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case "text":
          return escapeHtml(n.value);
        case "strong":
          return `<strong>${inline(n.children)}</strong>`;
        case "em":
          return `<em>${inline(n.children)}</em>`;
        case "code":
          return `<code>${escapeHtml(n.value)}</code>`;
        case "br":
          return "<br>";
        case "link":
          return `<a href="${escapeHtml(n.href)}" rel="noopener noreferrer nofollow">${inline(n.children)}</a>`;
      }
    })
    .join("");
}

function block(b: Block): string {
  switch (b.type) {
    case "heading": {
      const level = Math.min(Math.max(b.level, 3), 6);
      return `<h${level}>${inline(b.children)}</h${level}>`;
    }
    case "paragraph":
      return `<p>${inline(b.children)}</p>`;
    case "hr":
      return "<hr>";
    case "code":
      return `<pre>${escapeHtml(b.value)}</pre>`;
    case "blockquote":
      return `<blockquote>${b.children.map(block).join("")}</blockquote>`;
    case "list": {
      const tag = b.ordered ? "ol" : "ul";
      const start = b.ordered && b.start !== 1 ? ` start="${b.start}"` : "";
      const items = b.items.map((item) => `<li>${item.length === 1 && item[0].type === "paragraph" ? inline(item[0].children) : item.map(block).join("")}</li>`);
      return `<${tag}${start}>${items.join("")}</${tag}>`;
    }
    case "table": {
      const numeric = b.head.map((_, c) => b.rows.length > 0 && b.rows.every((r) => !inlineText(r[c]).trim() || isNumericCell(inlineText(r[c]))));
      const cls = (c: number) => (b.align[c] === "right" || (!b.align[c] && numeric[c]) ? ' class="r"' : b.align[c] === "center" ? ' class="c"' : "");
      const head = b.head.map((h, c) => `<th scope="col"${cls(c)}>${inline(h)}</th>`).join("");
      const rows = b.rows.map((r) => `<tr>${r.map((cell, c) => `<td${cls(c)}>${inline(cell)}</td>`).join("")}</tr>`).join("");
      return `<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
    }
  }
}

export function markdownToHtml(source: string): string {
  const blocks = parseMarkdown(source);
  return blocks.length ? blocks.map(block).join("\n") : "<p class=\"muted\">Bagian ini masih kosong.</p>";
}

export interface BriefHtmlInput {
  title: string;
  product: string;
  dateline: string;
  classification: string | null;
  /** "DRAF — …" note for unpublished briefs; null when published. */
  draftNote: string | null;
  sections: { heading: string; body_md: string }[];
  /** Download marking: who, when, download id (as on the PDF). */
  mark: string;
  /** data:image/png;base64,… of the Bakom lockup, or null to leave the logo out. */
  logo: string | null;
}

// Light print palette from DESIGN.md / the PDF: navy band, PDF gold rule (#B8912F), AA text on white.
const CSS = `
*{box-sizing:border-box}body{margin:0;background:#F2F5F8;color:#0B1A2A;font:15px/1.55 "Nunito Sans",system-ui,sans-serif}
main{max-width:860px;margin:24px auto;background:#fff;padding:32px 40px;border:1px solid #D6DFE8;border-radius:14px}
header .top{display:flex;justify-content:space-between;align-items:center;gap:16px}header img{height:64px;width:auto}
.badge{font:800 12px/1 Nunito,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;background:#C42A25;color:#fff;padding:6px 10px;border-radius:999px}
.cls{display:flex;flex-direction:column;align-items:flex-end;gap:6px;font-size:13px;color:#3D5166}
.band{margin-top:20px;background:#112A4F;color:#fff;padding:18px 22px;border-radius:10px;border-bottom:3px solid #B8912F}
.band p{margin:0;font:800 12px/1.4 Nunito,system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#E4BF75}
.band h1{margin:6px 0;font:900 24px/1.25 Nunito,system-ui,sans-serif}.band .dl{letter-spacing:.02em;text-transform:none;color:#D6DFE8;font:500 13px/1.4 ui-monospace,monospace}
.draft{margin:16px 0 0;background:#F7EED3;color:#7A5C12;padding:8px 12px;border-radius:8px;font-weight:700}
section{margin-top:26px}h2{font:900 18px/1.3 Nunito,system-ui,sans-serif;margin:0 0 10px;padding-bottom:6px;border-bottom:1px solid #D6DFE8}
h3,h4,h5,h6{font:800 15px/1.3 Nunito,system-ui,sans-serif;margin:14px 0 6px}p,li{max-width:72ch}ul,ol{padding-left:22px}li{margin:4px 0}
a{color:#0B7A71}code,pre{font-family:ui-monospace,monospace;font-size:13px;background:#E8EEF3;border-radius:4px}code{padding:0 4px}pre{padding:10px;overflow-x:auto}
blockquote{margin:0;background:#F7FAFC;padding:10px 14px;border-radius:8px;color:#3D5166}
table{border-collapse:collapse;width:100%;font-size:13px;margin:6px 0}th,td{padding:6px 10px;border-top:1px solid #D6DFE8;text-align:left;vertical-align:top}
th{background:#E8EEF3;font:800 12px/1.3 Nunito,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.06em;color:#3D5166}
.r{text-align:right;font-variant-numeric:tabular-nums}.c{text-align:center}.muted{color:#4F6276}
footer{margin-top:32px;padding-top:10px;border-top:1px solid #D6DFE8;font:500 12px/1.5 ui-monospace,monospace;color:#4F6276}
@media print{body{background:#fff}main{margin:0;border:0;padding:0}}
`;

export function briefHtml(b: BriefHtmlInput): string {
  const sections = b.sections
    .map((s) => `<section><h2>${escapeHtml(s.heading)}</h2>\n${markdownToHtml(s.body_md)}</section>`)
    .join("\n");
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(b.title)}</title><style>${CSS}</style></head>
<body><main>
<header><div class="top">${b.logo ? `<img src="${escapeHtml(b.logo)}" alt="Badan Komunikasi Pemerintah Republik Indonesia" width="143" height="64">` : ""}
<div class="cls"><span class="badge">TERBATAS</span>${b.classification ? `<span>${escapeHtml(b.classification)}</span>` : ""}</div></div>
<div class="band"><p>${escapeHtml(b.product)} · Kedeputian I · Monitoring &amp; Narasi</p><h1>${escapeHtml(b.title)}</h1><p class="dl">${escapeHtml(b.dateline)}</p></div>
${b.draftNote ? `<p class="draft">${escapeHtml(b.draftNote)}</p>` : ""}</header>
${sections}
<footer>BAKOM RI · Kedeputian I · ${escapeHtml(b.product)}<br>${escapeHtml(b.mark)}</footer>
</main></body></html>
`;
}

/** Download file name of a brief: "Flash-Report---Demo-20-Oktober-19-Okt-2026-v1.html" (PDF and HTML routes). */
export function downloadName(title: string, version: number, ext: "pdf" | "html"): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[–—]/g, "-") // "16–22 Okt" stays readable instead of "1622"
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
  return `${slug || "brief"}-v${version}.${ext}`;
}

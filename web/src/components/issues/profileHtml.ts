/**
 * Self-contained HTML of a Profiling Report (download as .html, and the source of the PDF). Inline CSS and SVG only:
 * no scripts, fonts or external requests. Every value is HTML-escaped. Light BAKOM document style, A4 print.
 */
import { escapeHtml as e } from "@/lib/pdf/footer";
import { fmtDateTime, fmtNumber } from "@/lib/format";
import { RISK_LABEL } from "./actorDb";
import type { Stance } from "./actors";
import { riskText, stanceText, type Block, type Cell, type ProfileReport } from "./profile";
import { layoutEgo, type PlacedNode } from "./sna";

/** Print-safe document colours (light paper; the app's light-theme hues). */
const INK = { navy: "#112A4F", gold: "#B8912F", fg: "#0B1A2A", muted: "#3D5166", line: "#D6DFE8", sunken: "#EEF2F6" };
export const STANCE_HEX: Record<Stance, string> = { kontra: "#B42420", netral: "#7A5C12", pro: "#1D7546" };
const ISSUE_HEX = "#22609F";

export const EGO_W = 560;
export const EGO_H = 300;

export interface DocMeta {
  email: string;
  downloadId: string;
  downloadedAt: Date;
}

const cell = (c: Cell) => (typeof c === "string" ? e(c) : `<a href="${e(c.href)}">${e(c.text)}</a>`);

function block(b: Block, r: ProfileReport): string {
  switch (b.t) {
    case "p":
      return `<p>${b.label ? `<b>${e(b.label)}:</b> ` : ""}${e(b.text)}</p>`;
    case "kv":
      return `<table class="kv">${b.rows.map(([k, v]) => `<tr><th>${e(k)}</th><td>${e(v)}</td></tr>`).join("")}</table>`;
    case "table":
      return `<table><thead><tr>${b.head.map((h) => `<th>${e(h)}</th>`).join("")}</tr></thead><tbody>${b.rows
        .map((row) => `<tr>${row.map((c) => `<td>${cell(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`;
    case "list":
      return `<ul>${b.items.map((i) => `<li>${e(i)}</li>`).join("")}</ul>`;
    case "gap":
      return `<p class="gap"><b>Celah data:</b> ${e(b.text)}</p>`;
    case "bars": {
      const max = Math.max(1, ...b.items.map((i) => i.value));
      return `<div class="bars"><p class="sub">${e(b.label)}</p>${b.items
        .map(
          (i) =>
            `<div class="bar"><span>${e(i.label)}</span><span class="track"><i style="width:${((i.value / max) * 100).toFixed(1)}%"></i></span><span class="v">${e(fmtNumber(i.value))}</span></div>`,
        )
        .join("")}</div>`;
    }
    case "ego":
      return egoSvg(r);
  }
}

const colour = (n: Pick<PlacedNode, "kind" | "stance">) => (n.kind === "actor" ? STANCE_HEX[n.stance ?? "netral"] : ISSUE_HEX);

export function egoSvg(r: ProfileReport): string {
  const nodes = layoutEgo(r.ego.centre, r.ego.neighbours, EGO_W, EGO_H);
  const [c, ...ring] = nodes;
  const lines = ring
    .map((n) => `<line x1="${c.x}" y1="${c.y}" x2="${n.x.toFixed(1)}" y2="${n.y.toFixed(1)}" stroke="${colour(n)}" stroke-opacity=".5" stroke-width="1.5"/>`)
    .join("");
  const marks = nodes
    .map((n) => {
      const shape =
        n.kind !== "actor"
          ? `<rect x="${(n.x - n.r).toFixed(1)}" y="${(n.y - n.r).toFixed(1)}" width="${(2 * n.r).toFixed(1)}" height="${(2 * n.r).toFixed(1)}" rx="4" ${n.kind === "topic" ? `fill="#fff" stroke="${ISSUE_HEX}" stroke-width="2"` : `fill="${ISSUE_HEX}"`}/>`
          : `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}" fill="${colour(n)}"${n === c ? ` stroke="${INK.gold}" stroke-width="3"` : ""}/>`;
      const label = n.labelAt
        ? `<text x="${n.labelAt.x.toFixed(1)}" y="${n.labelAt.y.toFixed(1)}" text-anchor="${n.labelAt.anchor}">${e(n.labelAt.text)}</text>`
        : "";
      return `<g><title>${e(n.label)}</title>${shape}${label}</g>`;
    })
    .join("");
  return `<svg class="ego" viewBox="0 0 ${EGO_W} ${EGO_H}" role="img" aria-label="Jaringan ego ${e(r.actor.name)}">${lines}${marks}</svg>`;
}

const CSS = `
*{box-sizing:border-box}body{margin:0;background:#fff;color:${INK.fg};font:13px/1.5 "Nunito Sans",Helvetica,Arial,sans-serif}
.page{max-width:900px;margin:0 auto;padding:24px}
header.doc{background:${INK.navy};color:#fff;border-radius:8px;padding:20px 24px;border-bottom:3px solid ${INK.gold}}
header.doc .k{font:800 12px/1 Nunito,Helvetica,Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#E4BF75}
header.doc h1{margin:8px 0 4px;font:900 24px/1.2 Nunito,Helvetica,Arial,sans-serif}
header.doc p{margin:0;color:#D9E3EE}
.card{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:16px 0}
.card div{background:${INK.sunken};border-radius:8px;padding:10px}
.card b{display:block;font:700 18px/1.2 "JetBrains Mono",Menlo,monospace}.card span{font-size:12px;color:${INK.muted}}
nav.toc{columns:2;font-size:12px;margin:12px 0 4px;padding:12px 16px;border:1px solid ${INK.line};border-radius:8px}
nav.toc a{color:${INK.fg};text-decoration:none}
section{border-top:1px solid ${INK.line};padding:12px 0}
h2,.sub{break-after:avoid}tr,.bar,.gap,svg.ego{break-inside:avoid}
h2{font:900 16px/1.3 Nunito,Helvetica,Arial,sans-serif;color:${INK.navy};margin:0 0 8px}
.conf{font:800 12px Nunito,Helvetica,Arial,sans-serif;color:${INK.muted};margin-left:8px}
table{width:100%;border-collapse:collapse;margin:6px 0 10px;font-size:12px}
th,td{text-align:left;vertical-align:top;padding:5px 8px;border-bottom:1px solid ${INK.line}}
thead th{font:800 12px Nunito,Helvetica,Arial,sans-serif;color:${INK.muted};text-transform:uppercase;letter-spacing:.06em}
table.kv th{width:28%;color:${INK.muted};font-weight:700}
a{color:#22609F}
.gap{background:${INK.sunken};border:1px dashed #BAC7D4;border-radius:6px;padding:6px 10px;color:${INK.muted}}
.sub{font-weight:700;margin:6px 0 4px}
.bar{display:grid;grid-template-columns:140px 1fr 48px;gap:8px;align-items:center;font-size:12px;margin:2px 0}
.track{height:8px;background:${INK.sunken};border-radius:4px;overflow:hidden}.track i{display:block;height:100%;background:#2E8B84}
.v{text-align:right;font-family:"JetBrains Mono",Menlo,monospace}
svg.ego{width:100%;max-width:${EGO_W}px;height:auto;display:block;margin:4px 0 8px}
svg.ego text{font:700 12px Nunito,Helvetica,Arial,sans-serif;fill:${INK.fg};paint-order:stroke;stroke:#fff;stroke-width:3px}
footer.doc{margin-top:16px;padding-top:8px;border-top:1px solid ${INK.gold};font-size:12px;color:${INK.muted}}
@page{size:A4;margin:14mm 14mm 22mm}
@media print{.page{padding:0;max-width:none}header.doc{border-radius:0}}
`;

/** The full document. `meta` names who downloaded it (printed in the footer, as on brief PDFs). */
export function profileHtml(r: ProfileReport, meta: DocMeta): string {
  const a = r.actor;
  const stats: [string, string][] = [
    [fmtNumber(a.mentions), "Sebutan berita"],
    [fmtNumber(a.statements), "Pernyataan"],
    [r.sentiment ? `${r.sentiment.net > 0 ? "+" : ""}${fmtNumber(r.sentiment.net)}` : "—", "Net sentimen berita"],
    [fmtNumber(a.issues.length), "Isu terkait"],
    [a.risk ? RISK_LABEL[a.risk.band] : "—", "Risiko"],
  ];
  const sections = r.sections
    .map(
      (s) =>
        `<section id="${e(s.id)}"><h2>${s.no !== null ? `${s.no}. ` : ""}${e(s.title)}${s.confidence ? `<span class="conf">Kepercayaan: ${e(s.confidence)}</span>` : ""}</h2>${s.blocks
          .map((b) => block(b, r))
          .join("")}</section>`,
    )
    .join("");
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(r.title)}</title><style>${CSS}</style></head><body><div class="page">
<header class="doc"><div class="k">Bakom RI · Kedeputian I · COMINT · Dokumen internal</div><h1>${e(r.title)}</h1><p>${e(r.subtitle)}</p><p>Sikap: ${e(stanceText(a))} · Risiko: ${e(riskText(a))} · Sebutan ${e(r.windowLabel)}</p></header>
<div class="card">${stats.map(([v, l]) => `<div><b>${e(v)}</b><span>${e(l)}</span></div>`).join("")}</div>
<nav class="toc" aria-label="Daftar isi">${r.sections.map((s) => `<div><a href="#${e(s.id)}">${s.no !== null ? `${s.no}. ` : "· "}${e(s.title)}</a></div>`).join("")}</nav>
${sections}
<footer class="doc">Diunduh oleh ${e(meta.email)} · ${e(fmtDateTime(meta.downloadedAt))} · ID ${e(meta.downloadId)} · Jangan diedarkan di luar Bakom RI.</footer>
</div></body></html>`;
}

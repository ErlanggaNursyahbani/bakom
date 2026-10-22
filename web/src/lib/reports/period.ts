/**
 * Template-based period report ("Laporan 7 hari · 16–22 Okt 2026") built only from stored data (pure, no LLM).
 * Every aggregate covers only the days that have data; the coverage is written into the report, gaps are never filled.
 */
import { fmtDate, fmtDateLong, fmtDateTime, fmtNumber, fmtSigned, NO_DATA } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import { coverage, fmtCoverage, fmtSpan, rangeDays, type Coverage, type Preset } from "@/lib/range";
import { mdEscape } from "./markdown";
import type { BriefSection } from "./template";

export interface Period {
  from: string;
  to: string;
  preset?: Preset;
}

export interface ArahanItem {
  timing: string | null;
  action: string;
  actors: string[];
  /** {pdf, page} of the curated PDF it was read from. */
  provenance?: unknown;
}

type Alignment = "sejalan" | "perlu_diselaraskan" | "menekan" | "netral";

export interface PeriodDraftData {
  period: Period;
  /** Editions inside the period, oldest first. */
  editions: { date: string; kind: "curated" | "pipeline" }[];
  /** The article window (07.00 WIB the day before `from` → 07.00 WIB on `to`, or the creation time). */
  window: LiveWindow;
  /** Days with at least one issue snapshot. */
  issueDays: string[];
  issues: {
    label: string;
    points: { date: string; vm: number | null }[];
    avgVm: number | null;
    peak: { vm: number; date: string } | null;
    daysTinggi: number;
    delta: number | null;
  }[];
  articles: {
    total: number;
    tagged: number;
    outlets: { outlet: string; articles: number }[];
    perDay: { date: string; articles: number }[];
    issues: { label: string; total: number }[];
  };
  mentions: { scanned: number; officials: { name: string; position: string | null; mentions: number }[] };
  statements: { alignment: Alignment; editionDate: string }[];
  /** Latest curated edition ≤ `to` with a statement register (null: none). */
  statementsThrough: string | null;
  /** Arahan P1 of the latest edition ≤ `to` that has one. */
  arahan: { editionDate: string; items: ArahanItem[] } | null;
}

/** Rows listed per table. */
export const TOP_N = 5;

const ALIGNMENT_LABEL: Record<Alignment, string> = {
  sejalan: "Sejalan",
  perlu_diselaraskan: "Perlu diselaraskan",
  menekan: "Menekan",
  netral: "Netral",
};

const short = (d: string) => fmtDate(d, "d MMM");
const vm = (n: number | null) => fmtNumber(n, { digits: 1 });

export function periodTitle(p: Period): string {
  return `Laporan ${rangeDays(p).length} hari · ${fmtSpan(p.from, p.to)}`;
}

/** The brief's stored period: briefs.provenance = {period: {from, to, preset?}, coverage: {available, total}}. */
export function readPeriod(provenance: unknown): { period: Period; coverage: Coverage } | null {
  const p = provenance as { period?: Partial<Period>; coverage?: Partial<Coverage> } | null;
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const { from, to, preset } = p?.period ?? {};
  const { available, total } = p?.coverage ?? {};
  if (typeof from !== "string" || typeof to !== "string" || !day.test(from) || !day.test(to)) return null;
  if (typeof available !== "number" || typeof total !== "number") return null;
  return { period: preset ? { from, to, preset } : { from, to }, coverage: { available, total } };
}

/** Issues whose VM rose (first → last VM in the period), biggest rise first. */
function risers(d: PeriodDraftData) {
  return d.issues
    .filter((i) => i.delta !== null && i.delta > 0)
    .sort((a, b) => b.delta! - a.delta!)
    .slice(0, 3)
    .map((i) => {
      const vms = i.points.filter((p): p is { date: string; vm: number } => p.vm !== null);
      return { ...i, first: vms[0], last: vms[vms.length - 1] };
    });
}

function ringkasan(d: PeriodDraftData, edCov: Coverage): string {
  const top = d.issues.find((i) => i.avgVm !== null);
  const rise = risers(d)[0];
  const lines = [
    `**Periode:** ${fmtSpan(d.period.from, d.period.to)} (${edCov.total} hari) · ${fmtCoverage(edCov).toLowerCase()} (hari dengan edisi).`,
    top
      ? `Viral Meter rata-rata tertinggi: **${mdEscape(top.label)}** (${vm(top.avgVm)}${top.peak ? `; puncak ${vm(top.peak.vm)} pada ${short(top.peak.date)}` : ""}).`
      : `Viral Meter: ${NO_DATA}.`,
    rise ? `Paling naik: **${mdEscape(rise.label)}** (${fmtSigned(rise.delta, { digits: 1 })}).` : null,
    d.articles.total > 0 ? `Pemberitaan terpantau: ${fmtNumber(d.articles.total)} artikel media.` : null,
    d.statements.length > 0 ? `Pernyataan pejabat tercatat: ${fmtNumber(d.statements.length)}.` : null,
  ];
  return lines.filter(Boolean).join("\n\n");
}

function isuTeratas(d: PeriodDraftData, total: number): string {
  const top = d.issues.filter((i) => i.avgVm !== null).slice(0, TOP_N);
  if (!top.length) return NO_DATA;
  return [
    "| # | Isu | VM rata-rata | Puncak | Hari di Tinggi | Hari berdata |",
    "|---:|---|---:|---|---:|---:|",
    ...top.map((i, n) => {
      const days = i.points.filter((p) => p.vm !== null).length;
      const peak = i.peak ? `${vm(i.peak.vm)} (${short(i.peak.date)})` : "—";
      return `| ${n + 1} | ${mdEscape(i.label)} | ${vm(i.avgVm)} | ${peak} | ${fmtNumber(i.daysTinggi)} | ${days} dari ${total} |`;
    }),
    "",
    "_Rata-rata dan puncak dihitung hanya dari hari yang punya snapshot Viral Meter._",
  ].join("\n");
}

function isuNaik(d: PeriodDraftData): string {
  const up = risers(d);
  if (up.length) {
    return up
      .map((i, n) => `${n + 1}. **${mdEscape(i.label)}:** ${vm(i.first.vm)} (${short(i.first.date)}) → ${vm(i.last.vm)} (${short(i.last.date)}), ${fmtSigned(i.delta, { digits: 1 })}`)
      .join("\n");
  }
  return d.issues.some((i) => i.delta !== null)
    ? "Tidak ada isu yang Viral Meter-nya naik dalam periode ini."
    : `${NO_DATA}: perlu minimal dua hari ber-Viral Meter per isu.`;
}

function media(d: PeriodDraftData): string {
  const a = d.articles;
  if (a.total === 0) return NO_DATA;
  const cov = coverage(a.perDay.map((p) => p.date), d.period);
  const busiest = a.perDay.reduce((m, p) => (p.articles > m.articles ? p : m), a.perDay[0]);
  const parts = [
    `**${fmtNumber(a.total)}** artikel dari sumber pipeline (RSS/GDELT), ${fmtNumber(a.tagged)} di antaranya terkait isu yang dipantau. ${fmtCoverage(cov)}.`,
    busiest ? `Hari tersibuk: ${fmtDateLong(busiest.date)} (${fmtNumber(busiest.articles)} artikel).` : null,
    a.outlets.length
      ? ["| Media | Artikel |", "|---|---:|", ...a.outlets.slice(0, TOP_N).map((o) => `| ${mdEscape(o.outlet)} | ${fmtNumber(o.articles)} |`)].join("\n")
      : null,
    a.issues.length
      ? `### Isu paling banyak diberitakan\n${a.issues
          .slice(0, TOP_N)
          .map((i, n) => `${n + 1}. ${mdEscape(i.label)}: ${fmtNumber(i.total)} artikel`)
          .join("\n")}`
      : null,
  ];
  return parts.filter(Boolean).join("\n\n");
}

function tokoh(d: PeriodDraftData): string {
  const top = d.mentions.officials.slice(0, TOP_N);
  if (!top.length) return NO_DATA;
  return [
    top.map((o, n) => `${n + 1}. **${mdEscape(o.name)}**${o.position ? ` (${mdEscape(o.position)})` : ""}: ${fmtNumber(o.mentions)} artikel`).join("\n"),
    `_Dihitung dari judul dan cuplikan ${fmtNumber(d.mentions.scanned)} artikel dalam periode._`,
  ].join("\n\n");
}

function pernyataan(d: PeriodDraftData): string {
  const through =
    d.statementsThrough && d.statementsThrough < d.period.to ? `_Data kurasi s.d. ${fmtDateLong(d.statementsThrough)}._` : null;
  if (!d.statements.length) return [NO_DATA, through].filter(Boolean).join("\n\n");
  const n = (a: Alignment) => d.statements.filter((s) => s.alignment === a).length;
  const registers = [...new Set(d.statements.map((s) => s.editionDate))].sort().map(short);
  return [
    [
      "| Keselarasan | Jumlah |",
      "|---|---:|",
      ...(Object.keys(ALIGNMENT_LABEL) as Alignment[]).map((a) => `| ${ALIGNMENT_LABEL[a]} | ${fmtNumber(n(a))} |`),
      `| **Total** | **${fmtNumber(d.statements.length)}** |`,
    ].join("\n"),
    `_Sumber: register pernyataan edisi ${registers.join(", ")}._`,
    through,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function arahan(d: PeriodDraftData): string {
  if (!d.arahan?.items.length) return NO_DATA;
  const { editionDate, items } = d.arahan;
  const before = editionDate < d.period.from ? " (sebelum periode ini)" : "";
  const pages = [
    ...new Set(
      items.flatMap((r) => {
        const p = r.provenance as { pdf?: unknown; page?: unknown } | null | undefined;
        return typeof p?.pdf === "string" ? [`${p.pdf}${typeof p.page === "number" ? ` hal. ${p.page}` : ""}`] : [];
      }),
    ),
  ];
  return [
    items
      .map((r, i) => {
        const actors = r.actors.length ? ` _${mdEscape(r.actors.join(" · "))}_` : "";
        return `${i + 1}. ${r.timing ? `**${mdEscape(r.timing)}** — ` : ""}${mdEscape(r.action)}${actors}`;
      })
      .join("\n"),
    `_Sumber: Arahan P1 edisi ${fmtDateLong(editionDate)}${before}${pages.length ? `, ${mdEscape(pages.join("; "))}` : ""}._`,
  ].join("\n\n");
}

function cakupan(d: PeriodDraftData, edCov: Coverage): string {
  const have = new Set(d.editions.map((e) => e.date));
  const missing = rangeDays(d.period).filter((x) => !have.has(x));
  const curated = d.editions.filter((e) => e.kind === "curated").length;
  return [
    `- Edisi: ${fmtCoverage(edCov).toLowerCase()} (${curated} kurasi dari PDF klien, ${d.editions.length - curated} pipeline berisi Viral Meter saja).`,
    missing.length ? `- Hari tanpa edisi: ${missing.map(short).join(", ")}. Data hari-hari itu tidak diisi atau diperkirakan.` : null,
    `- Viral Meter: ${fmtCoverage(coverage(d.issueDays, d.period)).toLowerCase()}.`,
    `- Artikel dihitung dalam jendela ${fmtWindow(d.window)} (hari berita 07.00–07.00 WIB).`,
    "- Label sentimen artikel belum tersedia, jadi laporan ini tidak memuat sentimen artikel.",
    "",
    `_Disusun otomatis dari data tersimpan, data per ${fmtDateTime(d.window.to)}. Periksa dan lengkapi sebelum diajukan._`,
  ]
    .filter((l) => l !== null)
    .join("\n");
}

export function buildPeriodDraft(d: PeriodDraftData): BriefSection[] {
  const edCov = coverage(
    d.editions.map((e) => e.date),
    d.period,
  );
  return [
    { key: "ringkasan-periode", heading: "Ringkasan periode", body_md: ringkasan(d, edCov) },
    { key: "isu-teratas", heading: "Isu teratas menurut Viral Meter", body_md: isuTeratas(d, edCov.total) },
    { key: "isu-naik", heading: "Isu paling naik", body_md: isuNaik(d) },
    { key: "media-volume", heading: "Media & volume pemberitaan", body_md: media(d) },
    { key: "tokoh", heading: "Tokoh paling disebut", body_md: tokoh(d) },
    { key: "pernyataan", heading: "Pernyataan dalam periode", body_md: pernyataan(d) },
    { key: "arahan", heading: "Arahan terakhir", body_md: arahan(d) },
    { key: "cakupan", heading: "Catatan cakupan data", body_md: cakupan(d, edCov) },
  ];
}

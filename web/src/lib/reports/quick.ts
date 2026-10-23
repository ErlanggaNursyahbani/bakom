/**
 * "Generate cepat" and "Report Topik Custom" drafts, built only from stored data (pure, no LLM).
 * Missing values are written as "Belum ada data", never estimated. Each builder returns brief sections for the
 * normal draft → review → publish workflow.
 */
import { fmtDate, fmtDateLong, fmtDateTime, fmtNumber, fmtPercent, fmtSigned, NO_DATA } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import { LEVEL_LABEL, TIER_LABEL, vmDelta, type Level, type Tier } from "@/lib/viral";
import { mdEscape } from "./markdown";
import type { BriefSection } from "./template";
import { TOPIC_TYPE_LABEL, type TopicType } from "./topic";
import type { BriefKind } from "./workflow";
import { KIND_LABEL } from "./workflow";

export type QuickId = "daily" | "flash" | "presiden" | "program" | "kl";

/** The five "Generate cepat" reports. Ids match the ⌘K "Report cepat" links (/laporan?cepat=<id>). */
export const QUICK_REPORTS: readonly { id: QuickId; label: string; description: string; kind: BriefKind }[] = [
  { id: "daily", label: "Daily Brief Lite", kind: "daily", description: "Ringkasan, temuan kunci, isu teratas menurut Viral Meter dan arahan P1 edisi." },
  { id: "flash", label: "Flash Report isu", kind: "topic", description: "Satu isu: Viral Meter dan level, tren 7 edisi, pemicu, sentimen, berita terbaru, rekomendasi." },
  { id: "presiden", label: "President & VP Watch", kind: "topic", description: "Sebutan berita, net sentimen per isu dan pernyataan Presiden dan Wapres, berdampingan." },
  { id: "program", label: "Program Prioritas", kind: "topic", description: "Viral Meter, level, sikap medsos dan nada berita tiap program prioritas." },
  { id: "kl", label: "K/L Watch", kind: "statement_map", description: "Keselarasan pernyataan pejabat, Viral Meter K/L dan sentimen komentar ke pejabat." },
];

export function isQuickId(v: unknown): v is QuickId {
  return typeof v === "string" && QUICK_REPORTS.some((q) => q.id === v);
}

/** Product label of a brief: the generated report's name (provenance.report) when it has one, else its kind. */
const REPORT_LABEL: Record<string, string> = {
  flash: "Flash Report",
  presiden: "President & VP Watch",
  program: "Program Prioritas",
  kl: "K/L Watch",
  topik: "Report Topik",
};

export function reportLabel(kind: BriefKind, provenance: unknown): string {
  const r = provenance && typeof provenance === "object" ? (provenance as { report?: unknown }).report : undefined;
  return typeof r === "string" && Object.hasOwn(REPORT_LABEL, r) ? REPORT_LABEL[r] : KIND_LABEL[kind];
}

const esc = (s: string | null | undefined) => (s ? mdEscape(s) : "");
const vm = (v: number | null) => fmtNumber(v, { digits: 1 });
const lvl = (l: Level | null) => (l ? LEVEL_LABEL[l] : "—");
const list = (items: string[], ordered = false) => (items.length ? items.map((s, i) => `${ordered ? `${i + 1}.` : "-"} ${s}`).join("\n") : NO_DATA);
const link = (title: string, url: string | null) => (url && /^https?:\/\//i.test(url) ? `[${mdEscape(title)}](${url})` : mdEscape(title));

export interface ArticleLine {
  title: string;
  outlet: string | null;
  url: string | null;
  publishedAt: Date | null;
}

const articleLine = (a: ArticleLine) => `${link(a.title, a.url)}${a.outlet ? ` · _${mdEscape(a.outlet)}_` : ""}${a.publishedAt ? ` · ${fmtDateTime(a.publishedAt)}` : ""}`;

function sourceSection(lines: (string | null)[]): BriefSection {
  return {
    key: "sumber",
    heading: "Sumber data",
    body_md: `_${lines.filter(Boolean).join(" ")} Disusun otomatis dari data COMINT; periksa dan lengkapi sebelum diajukan._`,
  };
}

// ---------------------------------------------------------------- Flash report (one issue)

export interface FlashData {
  date: string;
  asOf: Date | null;
  issue: {
    key: string;
    name: string;
    vm: number | null;
    vmPrev: number | null;
    tier: Tier | null;
    level: Level | null;
    kontraPct: number | null;
    proPct: number | null;
    trigger: string | null;
    summary: string | null;
    analysis: string[];
    dos: string[];
    donts: string[];
    responsibleKl: string[];
  };
  /** Up to 7 editions on or before `date`, oldest first; `curated` = client-brief edition (else pipeline). */
  trend: { date: string; vm: number | null; level: Level | null; curated: boolean }[];
  window: LiveWindow;
  articles: { total: number; items: ArticleLine[] };
  /** Sentiment labels of the window's articles on this issue. */
  labels: { positif: number; netral: number; negatif: number };
  officials: { name: string; mentions: number }[];
  recommendations: { priority: string; timing: string | null; action: string; actors: string[] }[];
  /** Edition the recommendations come from (the newest on or before `date` that has any for this issue). */
  recommendationsDate: string | null;
}

export function flashTitle(name: string, date: string, type?: TopicType): string {
  return `${type ? `${TOPIC_TYPE_LABEL[type]} — ` : "Flash Report — "}${name} · ${fmtDate(date)}`;
}

/** Sections for one issue. `type` (Report Topik) moves the section it asks about right after the summary. */
export function buildFlashDraft(d: FlashData, type: TopicType = "flash", note?: string): BriefSection[] {
  const s = d.issue;
  // Stored vm_prev first; curated snapshots often lack it, then the previous edition in the trend, but only one of
  // the same kind: a curated VM and a pipeline VM come from different methods and are not compared.
  const self = d.trend.find((t) => t.date === d.date);
  const before = d.trend.filter((t) => t.date < d.date).at(-1);
  const prev = s.vmPrev ?? (before && self && before.curated === self.curated ? before.vm : null);
  const delta = vmDelta(s.vm, prev);
  const head = [
    `**${mdEscape(s.name)}** — Viral Meter ${vm(s.vm)}${s.tier ? ` (${TIER_LABEL[s.tier]})` : ""}, level ${lvl(s.level)}` +
      `${s.kontraPct !== null ? `, kontra ${fmtPercent(s.kontraPct, { digits: 1 })}` : ""}` +
      `${delta !== null ? `, ${fmtSigned(delta, { digits: 1 })} dari edisi sebelumnya` : ""}.`,
    s.summary ? esc(s.summary) : null,
    s.responsibleKl.length ? `**K/L terkait:** ${esc(s.responsibleKl.join(" · "))}` : null,
  ];
  const labelled = d.labels.positif + d.labels.netral + d.labels.negatif;
  const sections: Record<string, BriefSection> = {
    ringkasan: { key: "ringkasan", heading: "Ringkasan", body_md: head.filter(Boolean).join("\n\n") },
    "viral-meter": {
      key: "viral-meter",
      heading: "Viral Meter dan level",
      body_md: d.trend.length
        ? [
            "| Edisi | Viral Meter | Level | Sumber |",
            "|---|---:|---|---|",
            ...d.trend.map((t) => `| ${fmtDate(t.date)} | ${vm(t.vm)} | ${lvl(t.level)} | ${t.curated ? "kurasi" : "pipeline"} |`),
          ].join("\n") + (d.trend.some((t) => t.curated) && d.trend.some((t) => !t.curated) ? "\n\n_VM kurasi dan VM pipeline dihitung dengan metode berbeda; bandingkan dalam sumber yang sama._" : "")
        : NO_DATA,
    },
    pemicu: {
      key: "pemicu",
      heading: "Pemicu dan analisis",
      body_md: [
        s.trigger ? `**Pemicu:** ${esc(s.trigger)}` : `**Pemicu:** ${NO_DATA}`,
        s.analysis.length ? list(s.analysis.map(mdEscape)) : null,
        s.dos.length ? `**Lakukan**\n${list(s.dos.map(mdEscape))}` : null,
        s.donts.length ? `**Hindari**\n${list(s.donts.map(mdEscape))}` : null,
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
    sentimen: {
      key: "sentimen",
      heading: "Sentimen",
      body_md: [
        s.kontraPct !== null || s.proPct !== null
          ? `Edisi ${fmtDate(d.date)}: kontra ${fmtPercent(s.kontraPct, { digits: 1 })}, pro ${fmtPercent(s.proPct, { digits: 1 })}.`
          : `% kontra dan % pro edisi ini: ${NO_DATA}.`,
        labelled
          ? `Label sikap ${fmtNumber(labelled)} berita isu ini di jendela berita: ${fmtNumber(d.labels.positif)} positif, ${fmtNumber(d.labels.netral)} netral, ${fmtNumber(d.labels.negatif)} negatif (sebagian bisa label sementara).`
          : "Belum ada berita isu ini yang berlabel sikap di jendela berita.",
      ].join("\n\n"),
    },
    aktor: {
      key: "aktor",
      heading: "Pejabat yang paling banyak disebut",
      body_md: d.officials.length ? list(d.officials.map((o) => `${mdEscape(o.name)} — ${fmtNumber(o.mentions)} berita`)) : NO_DATA,
    },
    berita: {
      key: "berita",
      heading: `Berita terbaru (${fmtNumber(d.articles.total)} di jendela berita)`,
      body_md: d.articles.items.length ? list(d.articles.items.map(articleLine)) : NO_DATA,
    },
    rekomendasi: {
      key: "rekomendasi",
      heading: `Rekomendasi tindakan${d.recommendationsDate && d.recommendationsDate !== d.date ? ` (edisi ${fmtDate(d.recommendationsDate)})` : ""}`,
      body_md: list(
        d.recommendations.map(
          (r) => `**${r.priority}**${r.timing ? ` · ${mdEscape(r.timing)}` : ""} — ${mdEscape(r.action)}${r.actors.length ? ` _${mdEscape(r.actors.join(" · "))}_` : ""}`,
        ),
        true,
      ),
    },
  };
  const order = ["ringkasan", "viral-meter", "pemicu", "sentimen", "aktor", "berita", "rekomendasi"];
  const lead = type === "sentimen" ? "sentimen" : type === "aktor" ? "aktor" : type === "rekomendasi" ? "rekomendasi" : null;
  const keys = lead ? ["ringkasan", lead, ...order.filter((k) => k !== "ringkasan" && k !== lead)] : order;
  return [
    ...keys.map((k) => sections[k]),
    sourceSection([
      note ?? null,
      `Snapshot isu edisi ${fmtDateLong(d.date)}${d.asOf ? `, data per ${fmtDateTime(d.asOf)}` : ""}.`,
      `Berita pipeline ${fmtWindow(d.window)}.`,
    ]),
  ];
}

// ---------------------------------------------------------------- Keyword report (Report Topik, no tracked issue)

export interface KeywordData {
  terms: string[];
  window: LiveWindow;
  total: number;
  outlets: { outlet: string; articles: number }[];
  perDay: { date: string; articles: number }[];
  items: ArticleLine[];
  officials: { name: string; mentions: number }[];
}

export function keywordTitle(terms: string[], date: string): string {
  return `Report Topik — ${terms.join(" ")} · ${fmtDate(date)}`;
}

export function buildKeywordDraft(d: KeywordData, note?: string): BriefSection[] {
  const q = mdEscape(d.terms.join(" "));
  return [
    {
      key: "ringkasan",
      heading: "Ringkasan",
      body_md:
        `Kata kunci **${q}** muncul di ${fmtNumber(d.total)} judul atau cuplikan berita pipeline ${fmtWindow(d.window)}. ` +
        "Topik ini belum dipetakan sebagai isu COMINT, jadi tidak punya Viral Meter atau level.",
    },
    {
      key: "volume",
      heading: "Volume per hari",
      body_md: d.perDay.length ? ["| Hari berita | Berita |", "|---|---:|", ...d.perDay.map((p) => `| ${fmtDate(p.date)} | ${fmtNumber(p.articles)} |`)].join("\n") : NO_DATA,
    },
    {
      key: "media",
      heading: "Media terbanyak",
      body_md: d.outlets.length ? list(d.outlets.map((o) => `${mdEscape(o.outlet)} — ${fmtNumber(o.articles)} berita`)) : NO_DATA,
    },
    {
      key: "aktor",
      heading: "Pejabat yang paling banyak disebut",
      body_md: d.officials.length ? list(d.officials.map((o) => `${mdEscape(o.name)} — ${fmtNumber(o.mentions)} berita`)) : NO_DATA,
    },
    { key: "berita", heading: "Berita terbaru", body_md: d.items.length ? list(d.items.map(articleLine)) : NO_DATA },
    { key: "rekomendasi", heading: "Rekomendasi tindakan", body_md: "_Diisi analis: topik ini belum punya arahan di brief kurasi._" },
    sourceSection([note ?? null, `Pencarian kata kunci di berita pipeline ${fmtWindow(d.window)}.`]),
  ];
}

// ---------------------------------------------------------------- Program Prioritas

export interface ProgramData {
  /** Edition the snapshots come from (the newest on or before the requested date). */
  editionDate: string;
  date: string;
  programs: {
    name: string;
    vm: number | null;
    level: Level | null;
    socialPro: number | null;
    socialKontra: number | null;
    newsVerdict: string | null;
  }[];
}

export function buildProgramDraft(d: ProgramData): BriefSection[] {
  const rows = [...d.programs].sort((a, b) => (b.vm ?? -1) - (a.vm ?? -1));
  const top = rows[0];
  const siaga = rows.filter((r) => r.level === "siaga" || r.level === "krisis");
  return [
    {
      key: "ringkasan",
      heading: "Ringkasan",
      body_md: top
        ? `${fmtNumber(rows.length)} program prioritas terpantau. Viral Meter tertinggi: **${mdEscape(top.name)}** (${vm(top.vm)}, ${lvl(top.level)}).` +
          (siaga.length ? ` Siaga atau lebih: ${siaga.map((r) => mdEscape(r.name)).join(", ")}.` : " Tidak ada program di level Siaga.")
        : NO_DATA,
    },
    {
      key: "tabel",
      heading: "Portofolio program",
      body_md: rows.length
        ? [
            "| Program | Viral Meter | Level | Pro medsos | Kontra medsos |",
            "|---|---:|---|---:|---:|",
            ...rows.map((r) => `| ${mdEscape(r.name)} | ${vm(r.vm)} | ${lvl(r.level)} | ${fmtPercent(r.socialPro, { digits: 0 })} | ${fmtPercent(r.socialKontra, { digits: 0 })} |`),
          ].join("\n")
        : NO_DATA,
    },
    {
      key: "nada-berita",
      heading: "Nada berita per program",
      body_md: list(rows.filter((r) => r.newsVerdict).map((r) => `**${mdEscape(r.name)}:** ${mdEscape(r.newsVerdict!)}`)),
    },
    sourceSection([
      d.editionDate !== d.date ? `Edisi ${fmtDate(d.date)} belum punya data program; dipakai edisi kurasi ${fmtDate(d.editionDate)}.` : null,
      `Snapshot program edisi ${fmtDateLong(d.editionDate)}.`,
    ]),
  ];
}

// ---------------------------------------------------------------- K/L Watch

export interface KlData {
  date: string;
  /** Register edition (newest with statements on or before `date`); null = none. */
  registerDate: string | null;
  counts: { sejalan: number; perlu_diselaraskan: number; menekan: number; netral: number; total: number };
  misaligned: { speaker: string; institution: string | null; date: string | null; summary: string; alignment: string; action: string }[];
  vm: { abbr: string; vm: number; topic: string }[];
  /** Comment sentiment toward officials/institutions, most negative first. */
  sentiment: { name: string; net: number; scope: string }[];
}

export function buildKlDraft(d: KlData): BriefSection[] {
  const c = d.counts;
  const off = c.perlu_diselaraskan + c.menekan;
  return [
    {
      key: "ringkasan",
      heading: "Ringkasan",
      body_md: c.total
        ? `${fmtNumber(c.total)} pernyataan pejabat di register; ${fmtNumber(off)} belum sejalan dengan pesan pusat (${fmtNumber(c.menekan)} menekan, ${fmtNumber(c.perlu_diselaraskan)} perlu diselaraskan).` +
          (d.vm[0] ? ` Viral Meter K/L tertinggi: **${mdEscape(d.vm[0].abbr)}** (${vm(d.vm[0].vm)}, isu ${mdEscape(d.vm[0].topic)}).` : "")
        : `Register pernyataan: ${NO_DATA}.`,
    },
    {
      key: "tidak-selaras",
      heading: "Pernyataan tidak selaras dan aksinya",
      body_md: d.misaligned.length
        ? list(
            d.misaligned.map(
              (m) =>
                `**${mdEscape(m.speaker)}**${m.institution ? ` (${mdEscape(m.institution)})` : ""}${m.date ? ` · ${fmtDate(m.date, "d MMM")}` : ""} · ${mdEscape(m.alignment)} — ${mdEscape(m.summary)}\n  _Aksi: ${mdEscape(m.action)}_`,
            ),
            true,
          )
        : c.total
          ? "Semua pernyataan terpetakan sejalan atau netral."
          : NO_DATA,
    },
    {
      key: "viral-meter-kl",
      heading: "Viral Meter K/L",
      body_md: d.vm.length ? ["| K/L | Viral Meter | Isu |", "|---|---:|---|", ...d.vm.map((r) => `| ${mdEscape(r.abbr)} | ${vm(r.vm)} | ${mdEscape(r.topic)} |`)].join("\n") : NO_DATA,
    },
    {
      key: "sentimen-pejabat",
      heading: "Sentimen komentar ke pejabat dan instansi (net)",
      body_md: d.sentiment.length ? list(d.sentiment.map((r) => `${mdEscape(r.name)} — net ${fmtSigned(r.net, { digits: 1 })} (${mdEscape(r.scope)})`)) : NO_DATA,
    },
    sourceSection([d.registerDate ? `Register pernyataan edisi ${fmtDateLong(d.registerDate)}.` : "Belum ada register pernyataan.", `Edisi ${fmtDateLong(d.date)}.`]),
  ];
}

// ---------------------------------------------------------------- President & VP Watch

export interface PresidenDraftData {
  date: string;
  headline: string;
  window: LiveWindow;
  /** Rows of the Bandingkan table (components/presiden/model compareRows). */
  metrics: { label: string; presiden: string; wapres: string }[];
  persons: {
    role: string;
    name: string;
    issues: { label: string; articles: number; net: number | null }[];
    statements: { date: string | null; summary: string; alignment: string }[];
    latest: ArticleLine[];
  }[];
}

export function buildPresidenDraft(d: PresidenDraftData): BriefSection[] {
  const [p, w] = d.persons;
  return [
    { key: "ringkasan", heading: "Ringkasan", body_md: mdEscape(d.headline) },
    {
      key: "metrik",
      heading: "Presiden dan Wapres berdampingan",
      body_md: ["| Metrik | Presiden | Wapres |", "|---|---:|---:|", ...d.metrics.map((m) => `| ${mdEscape(m.label)} | ${mdEscape(m.presiden)} | ${mdEscape(m.wapres)} |`)].join("\n"),
    },
    ...d.persons.flatMap((x) => [
      {
        key: `isu-${x.role.toLowerCase()}`,
        heading: `${x.role}: isu dan net sentimen per isu`,
        body_md: x.issues.length
          ? ["| Isu | Berita | Net |", "|---|---:|---:|", ...x.issues.map((i) => `| ${mdEscape(i.label)} | ${fmtNumber(i.articles)} | ${i.net === null ? "—" : fmtSigned(i.net, { digits: 0 })} |`)].join("\n")
          : NO_DATA,
      },
      {
        key: `pernyataan-${x.role.toLowerCase()}`,
        heading: `${x.role}: pernyataan di register`,
        body_md: list(x.statements.slice(0, 5).map((s) => `${s.date ? `${fmtDate(s.date, "d MMM")} · ` : ""}${mdEscape(s.alignment)} — ${mdEscape(s.summary)}`)),
      },
      { key: `berita-${x.role.toLowerCase()}`, heading: `${x.role}: berita terbaru`, body_md: list(x.latest.map(articleLine)) },
    ]),
    {
      key: "belum-terhubung",
      heading: "Survei, video pendek dan komentar",
      body_md: "Sumber belum terhubung: survei persepsi publik, video pendek (TikTok/IG) dan komentar paling disukai belum masuk ke sistem.",
    },
    sourceSection([
      `Berita pipeline ${fmtWindow(d.window)} yang menyebut ${mdEscape(p?.name ?? "Presiden")} atau ${mdEscape(w?.name ?? "Wapres")}.`,
      "Net per isu hanya bila minimal 3 berita berlabel.",
    ]),
  ];
}

export function quickTitle(id: Exclude<QuickId, "daily" | "flash">, date: string): string {
  const label = QUICK_REPORTS.find((q) => q.id === id)!.label;
  return `${label} — ${fmtDateLong(date)}`;
}

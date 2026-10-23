/** Program prioritas domain logic. Pure and unit-tested; validates the jsonb fields before the UI trusts them. */
import { fmtNumber } from "@/lib/format";
import type { Level, Tier } from "@/lib/viral";
import type { Provenance } from "@/components/people/model";

export type Sentiment = "positif" | "netral" | "negatif";

export interface ProgramRow {
  key: string;
  name: string;
  issueKey: string | null;
  socialPro: number | null;
  socialKontra: number | null;
  socialNote: string | null;
  newsVerdict: string | null;
  newsSentiment: unknown;
  subtopics: unknown;
  topCommentParaphrase: string | null;
  vm: number | null;
  level: Level | null;
  provenance: Provenance | null;
}

export interface Split {
  pro: number;
  kontra: number;
}

/** Pro/kontra share normalised to 100 (printed values can be rounded). null when either side is missing. */
export function proKontraSplit(pro: number | null, kontra: number | null): Split | null {
  if (pro === null || kontra === null || pro < 0 || kontra < 0 || pro + kontra === 0) return null;
  const p = Math.round((pro / (pro + kontra)) * 1000) / 10;
  return { pro: p, kontra: Math.round((100 - p) * 10) / 10 };
}

export interface NewsSentiment {
  positivePct: number;
  neutralPct: number;
  negativePct: number;
  score: number | null;
  window: string | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Parses program_snapshots.news_sentiment ({positive_pct, neutral_pct, negative_pct, score, window}). */
export function parseNewsSentiment(raw: unknown): NewsSentiment | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const [p, n, g] = [num(o.positive_pct), num(o.neutral_pct), num(o.negative_pct)];
  if (p === null || n === null || g === null) return null;
  return {
    positivePct: p,
    neutralPct: n,
    negativePct: g,
    score: num(o.score),
    window: typeof o.window === "string" ? o.window : null,
  };
}

export interface Subtopic {
  label: string;
  sentiment: Sentiment | null;
}

export function parseSubtopics(raw: unknown): Subtopic[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    if (typeof o.label !== "string" || !o.label.trim()) return [];
    const s = o.sentiment;
    return [
      {
        label: o.label.trim(),
        sentiment: s === "positif" || s === "netral" || s === "negatif" ? s : null,
      },
    ];
  });
}

/** "cenderung positif" -> positif, etc. Unknown verdicts -> null (shown as plain text). */
export function verdictSentiment(verdict: string | null): Sentiment | null {
  const v = verdict?.toLowerCase() ?? "";
  if (v.includes("positif")) return "positif";
  if (v.includes("negatif")) return "negatif";
  if (v.includes("berimbang") || v.includes("netral")) return "netral";
  return null;
}

const LEVEL_RANK: Record<Level, number> = { krisis: 3, siaga: 2, waspada: 1 };

/** Most urgent first: level, then VM; programs without VM last. */
export function rankPrograms<T extends Pick<ProgramRow, "level" | "vm" | "name">>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      (b.level ? LEVEL_RANK[b.level] : 0) - (a.level ? LEVEL_RANK[a.level] : 0) ||
      (b.vm ?? -1) - (a.vm ?? -1) ||
      a.name.localeCompare(b.name, "id"),
  );
}

export function shortName(name: string): string {
  return name.replace(/\s*\(.*\)\s*$/, "");
}

/** /program takeaway: how many programs need attention and which is most opposed on social media. */
export function programsTakeaway(rows: readonly ProgramRow[]): string {
  if (rows.length === 0) return "Belum ada data program prioritas untuk edisi ini.";
  const siaga = rows.filter((r) => r.level === "siaga" || r.level === "krisis");
  const opposed = rows
    .map((r) => ({ r, s: proKontraSplit(r.socialPro, r.socialKontra) }))
    .filter((x): x is { r: ProgramRow; s: Split } => x.s !== null && x.s.kontra > 50)
    .sort((a, b) => b.s.kontra - a.s.kontra)[0];
  // Short (≤ ~44ch per clause) and each name once: several Siaga programs are counted, not listed.
  const head =
    siaga.length === 0
      ? "Tidak ada program berstatus Siaga"
      : siaga.length === 1
        ? `${shortName(siaga[0].name)} satu-satunya program berstatus Siaga`
        : `${fmtNumber(siaga.length)} program berstatus Siaga`;
  if (!opposed) return `${head}.`;
  if (siaga.length === 1 && opposed.r === siaga[0]) return `${head} dan paling banyak ditolak di media sosial.`;
  return `${head}; ${shortName(opposed.r.name)} paling banyak ditolak di media sosial.`;
}

// ---------------------------------------------------------------- date range

/** A program's Viral Meter over a range: its linked issue's snapshots (null when it has none in the range). */
export interface ProgramVm {
  key: string;
  name: string;
  series: { avgVm: number | null; daysTinggi: number } | null;
}

/** Highest average VM first; programs without one last, then by name. */
export function rankProgramVm<T extends ProgramVm>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => (b.series?.avgVm ?? -1) - (a.series?.avgVm ?? -1) || a.name.localeCompare(b.name, "id"));
}

export interface VmDay {
  date: string;
  vm: number | null;
  tier: Tier | null;
}

/** One point per day of the range; days without a snapshot stay null (a gap, never interpolated). */
export function fillDays(days: readonly string[], points: readonly VmDay[]): VmDay[] {
  const m = new Map(points.map((p) => [p.date, p]));
  return days.map((date) => m.get(date) ?? { date, vm: null, tier: null });
}

/** Range takeaway: the most viral program on average and how many touched Tinggi, in words where possible. */
export function programsRangeTakeaway(rows: readonly ProgramVm[]): string {
  const ranked = rankProgramVm(rows).filter((r) => r.series?.avgVm != null);
  if (ranked.length === 0) return "Belum ada Viral Meter program prioritas dalam rentang ini.";
  const top = shortName(ranked[0].name);
  const hot = ranked.filter((r) => (r.series?.daysTinggi ?? 0) > 0);
  if (hot.length === 0) return `${top} paling viral sepanjang rentang; tidak ada program yang masuk zona Tinggi.`;
  if (hot.length > 1 && hot.length === rows.length) return `${top} paling viral sepanjang rentang; semua program sempat masuk zona Tinggi.`;
  if (hot.length === 1 && hot[0] === ranked[0]) return `${top} paling viral sepanjang rentang dan satu-satunya yang masuk zona Tinggi.`;
  return `${top} paling viral sepanjang rentang; ${fmtNumber(hot.length)} program sempat masuk zona Tinggi.`;
}

const WORD: Record<Sentiment, string> = {
  positif: "positif",
  netral: "berimbang",
  negatif: "negatif",
};

/** Detail takeaway: social majority + news verdict, in words (numbers sit in the KPI row). */
export function programTakeaway(p: ProgramRow): string {
  const split = proKontraSplit(p.socialPro, p.socialKontra);
  const name = shortName(p.name);
  const social = split
    ? split.pro > 55
      ? `Media sosial mayoritas mendukung ${name}`
      : split.kontra > 55
        ? `Media sosial mayoritas menolak ${name}`
        : `Media sosial terbelah soal ${name}`
    : `Percakapan media sosial soal ${name} belum cukup untuk diukur`;
  const v = verdictSentiment(p.newsVerdict);
  const news = v ? `berita ${WORD[v]}` : p.newsVerdict ? `berita ${p.newsVerdict}` : "nada berita belum ada data";
  return `${social}; ${news}.`;
}

// ---------------------------------------------------------------- recommendations

export interface RecommendationRow {
  id: number;
  product: string | null;
  kind: string | null;
  priority: "P1" | "P2" | "P3";
  priorityLabel: string | null;
  timing: string | null;
  action: string;
  actors: string[];
  kpi: string | null;
  goal: string | null;
  channel: string | null;
  risk: string | null;
  sortOrder: number | null;
}

const PRODUCT_LABEL: Record<string, string> = {
  daily: "Daily Brief",
  media_summary: "Media Summary",
  topic: "Laporan topik",
  statement_map: "Peta Pernyataan",
};

const PRODUCT_ORDER = ["daily", "topic", "media_summary", "statement_map"];

export function productLabel(product: string | null): string {
  return product ? (PRODUCT_LABEL[product] ?? product) : "Lainnya";
}

/** Recommendations grouped per source product (fixed order), each sorted by priority then printed order. */
export function groupRecommendations(
  rows: readonly RecommendationRow[],
): { product: string | null; label: string; items: RecommendationRow[] }[] {
  const groups = new Map<string | null, RecommendationRow[]>();
  for (const r of rows) groups.set(r.product, [...(groups.get(r.product) ?? []), r]);
  const rank = (p: string | null) => (p && PRODUCT_ORDER.includes(p) ? PRODUCT_ORDER.indexOf(p) : PRODUCT_ORDER.length);
  return [...groups]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([product, items]) => ({
      product,
      label: productLabel(product),
      items: [...items].sort((a, b) => a.priority.localeCompare(b.priority) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id),
    }));
}

// ---------------------------------------------------------------- portfolio

/** Net social sentiment: pro minus kontra share (−100..100, rounded). null when either side is missing. */
export function socialNet(p: Pick<ProgramRow, "socialPro" | "socialKontra">): number | null {
  const split = proKontraSplit(p.socialPro, p.socialKontra);
  return split ? Math.round(split.pro - split.kontra) : null;
}

/** BLUF body: the most viral program and how much of the portfolio is actually measured. */
export function programsBody(rows: readonly ProgramRow[]): string {
  const top = [...rows].filter((r) => r.vm !== null).sort((a, b) => (b.vm as number) - (a.vm as number))[0];
  const social = rows.filter((r) => socialNet(r) !== null).length;
  const head = top ? `VM tertinggi: ${shortName(top.name)} (${fmtNumber(top.vm, { digits: 1 })}).` : "Viral Meter program belum ada data.";
  return `${head} Ukuran pro/kontra media sosial baru ada untuk ${fmtNumber(social)} dari ${fmtNumber(rows.length)} program.`;
}

// ---------------------------------------------------------------- sample rule (old COMINT "sampel <10")

/** Fewer labelled items than this: the pro/kontra split is not concluded (old COMINT rule, same as the pipeline). */
export const MIN_SAMPLE = 10;

export type SplitReading = { kind: "ok"; split: Split; n: number | null } | { kind: "small"; n: number | null } | { kind: "none" };

const SMALL_NOTE = /sedikit/i;

/**
 * Old COMINT rule "sampel <10, tidak disimpulkan". `n` = labelled items behind the split when known (pipeline);
 * the curated briefs print no n, but say so in `note` ("percakapan sangat sedikit") when the sample was too small.
 */
export function readSplit(pro: number | null, kontra: number | null, n: number | null, note: string | null = null): SplitReading {
  if (n !== null && n < MIN_SAMPLE) return { kind: "small", n };
  const split = proKontraSplit(pro, kontra);
  if (split) return { kind: "ok", split, n };
  if (note && SMALL_NOTE.test(note)) return { kind: "small", n };
  return { kind: "none" };
}

// ---------------------------------------------------------------- priority map + portfolio table

/** A program with its linked issue's snapshot on one edition (all null when the issue has none that day). */
export interface ProgramIssue {
  key: string;
  name: string;
  issueKey: string | null;
  issueName: string | null;
  vm: number | null;
  proPct: number | null;
  kontraPct: number | null;
  level: Level | null;
  /** Labelled articles behind pro/kontra (pipeline provenance). */
  labelled: number | null;
}

/** "kurasi" = the edition's curated program cards (net = media sosial); "pipeline" = the linked issue's snapshot. */
export type PortfolioSource = "kurasi" | "pipeline";

export interface PortfolioRow {
  key: string;
  name: string;
  issueKey: string | null;
  issueName: string | null;
  vm: number | null;
  /** Pro minus kontra, −100..100 (rounded). */
  net: number | null;
  /** Why `net` is missing: sample too small, or not measured. */
  netGap: "small" | "none" | null;
  level: Level | null;
  /** Map/table number: VM rank, highest first (programs without VM last, by name). */
  no: number;
}

function numbered(rows: Omit<PortfolioRow, "no">[]): PortfolioRow[] {
  return [...rows]
    .sort((a, b) => (b.vm ?? -1) - (a.vm ?? -1) || a.name.localeCompare(b.name, "id"))
    .map((r, i) => ({ ...r, no: i + 1 }));
}

const gapOf = (r: SplitReading): PortfolioRow["netGap"] => (r.kind === "ok" ? null : r.kind);

/**
 * Every program, numbered by VM. Curated: VM, level and social pro/kontra from the edition's program cards.
 * Pipeline: the linked issue's VM, level and news pro/kontra (net = pro − kontra; neutral articles count in n).
 */
export function portfolioRows(source: PortfolioSource, all: readonly ProgramIssue[], curated: readonly ProgramRow[] = []): PortfolioRow[] {
  const cards = new Map(curated.map((p) => [p.key, p]));
  return numbered(
    all.map((p) => {
      const base = { key: p.key, name: p.name, issueKey: p.issueKey, issueName: p.issueName };
      if (source === "kurasi") {
        const c = cards.get(p.key);
        const r = readSplit(c?.socialPro ?? null, c?.socialKontra ?? null, null, c?.socialNote ?? null);
        return { ...base, vm: c?.vm ?? null, net: r.kind === "ok" ? Math.round(r.split.pro - r.split.kontra) : null, netGap: gapOf(r), level: c?.level ?? null };
      }
      const r = readSplit(p.proPct, p.kontraPct, p.labelled);
      const net = r.kind === "ok" && p.proPct !== null && p.kontraPct !== null ? Math.round(p.proPct - p.kontraPct) : null;
      return { ...base, vm: p.vm, net, netGap: gapOf(r), level: p.level };
    }),
  );
}

export type Risk = "tinggi" | "sedang" | "rendah";

/**
 * Risk read off the map, nothing else: kontra above the watch line = tinggi (prioritas respons), kontra below it =
 * sedang (pantau), pro or balanced = rendah. null without both values.
 */
export function portfolioRisk(vm: number | null, net: number | null, watch: number): Risk | null {
  if (vm === null || net === null) return null;
  if (net >= 0) return "rendah";
  return vm > watch ? "tinggi" : "sedang";
}

/** Mark colour band: pro from +10, kontra from −10, berimbang between. */
export function netTone(net: number): "positive" | "negative" | "neutral" {
  return net >= 10 ? "positive" : net <= -10 ? "negative" : "neutral";
}

/** Media & Bukti domain logic. Pure: unit-tested, usable by server pages and client charts. */
import { scopeLabel, type Provenance } from "@/components/people/model";
import { fmtDate } from "@/lib/format";

/** Daily series per media scope. Volume keys that don't exist yet simply render "Belum ada data". */
const SCOPE_SERIES: Record<string, { score: string; volume: string }> = {
  umum: { score: "ms-score-narasi-harian", volume: "ms-volume-berita-harian" },
  mbg: { score: "mbg-score-narasi-harian", volume: "mbg-volume-medsos-harian" },
};

export function seriesKeysFor(scope: string): {
  score: string;
  volume: string;
} {
  return (
    SCOPE_SERIES[scope] ?? {
      score: `${scope}-score-narasi-harian`,
      volume: `${scope}-volume-harian`,
    }
  );
}

const SCOPE_NAME: Record<string, string> = {
  umum: "berita daring nasional",
  mbg: "berita MBG/BGN",
};

export function mediaScopeName(scope: string): string {
  return SCOPE_NAME[scope] ?? `berita ${scopeLabel(scope)}`;
}

export function mediaScopeTab(scope: string): string {
  return scope === "mbg" ? "MBG/BGN" : scopeLabel(scope);
}

/** Scopes ordered: umum first, then alphabetical. */
export function orderScopes(scopes: readonly string[]): string[] {
  return [...new Set(scopes)].sort((a, b) => (a === "umum" ? -1 : b === "umum" ? 1 : a.localeCompare(b)));
}

// ---------------------------------------------------------------- time series

/** The n WIB calendar days ending at `date` (inclusive), ascending: 'YYYY-MM-DD'. */
export function lastNDays(date: string, n: number): string[] {
  const end = Date.parse(`${date}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(end - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

export interface DayValue {
  day: string;
  value: number;
}

export interface TrendPoint {
  day: string;
  score: number | null;
  volume: number | null;
}

/** One row per day in the window; missing days stay null (never interpolated). */
export function buildTrend(days: readonly string[], score: readonly DayValue[], volume: readonly DayValue[]): TrendPoint[] {
  const s = new Map(score.map((p) => [p.day, p.value]));
  const v = new Map(volume.map((p) => [p.day, p.value]));
  return days.map((day) => ({
    day,
    score: s.get(day) ?? null,
    volume: v.get(day) ?? null,
  }));
}

/** Latest value and its change vs the previous available point. */
export function latestWithDelta(points: readonly DayValue[]): { value: number; day: string; delta: number | null } | null {
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day));
  const last = sorted.at(-1);
  if (!last) return null;
  const prev = sorted.at(-2);
  return {
    value: last.value,
    day: last.day,
    delta: prev ? Math.round((last.value - prev.value) * 10) / 10 : null,
  };
}

// ---------------------------------------------------------------- clusters

export interface ClusterRow {
  key: string;
  name: string;
  scope: string;
  issueKey: string | null;
  window: string | null;
  sharePct: number | null;
  score: number | null;
  positiveNarrative: string | null;
  criticalNarrative: string | null;
  provenance: Provenance | null;
}

/** Most positive first; clusters without a score go last. */
export function rankClusters<T extends { score: number | null; name: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    if (a.score === null || b.score === null) return a.score === null ? (b.score === null ? 0 : 1) : -1;
    return b.score - a.score || a.name.localeCompare(b.name, "id");
  });
}

function toneWord(score: number): string {
  if (score > 20) return "positif";
  if (score > 5) return "positif tipis";
  if (score >= -5) return "berimbang";
  if (score >= -20) return "negatif tipis";
  return "negatif";
}

/** /media takeaway: tone of the scope's narrative + where the pressure comes from. No raw numbers (KPIs carry them). */
export function mediaTakeaway(scope: string, score: number | null, clusters: readonly ClusterRow[]): string {
  const head = score === null ? `Narasi ${mediaScopeName(scope)}` : `Narasi ${mediaScopeName(scope)} ${toneWord(score)}`;
  const negative = clusters
    .filter((c) => c.score !== null && c.score < 0)
    .sort((a, b) => (a.score as number) - (b.score as number))
    .map((c) => c.name);
  if (clusters.length === 0) return `${head}; klaster narasi belum ada data.`;
  if (negative.length === 0) return `${head}; tidak ada klaster yang bernada negatif.`;
  // One cluster only keeps the headline near the 44ch measure; the rest are in the chart.
  return `${head}; tekanan terbesar dari ${negative[0]}.`;
}

// ---------------------------------------------------------------- date range

export interface DayVolume {
  date: string;
  /** null = no articles that day (a gap, never a zero). */
  articles: number | null;
}

/** One row per day of the range; days without articles stay null. */
export function volumePerDay(days: readonly string[], perDay: readonly { date: string; articles: number }[]): DayVolume[] {
  const m = new Map(perDay.map((p) => [p.date, p.articles]));
  return days.map((date) => ({ date, articles: m.get(date) ?? null }));
}

/**
 * Range-mode /media takeaway: the busiest news day and the most active outlet, in words (the KPIs and charts
 * carry the numbers). Ties on the peak: the earliest day.
 */
export function mediaRangeTakeaway(
  perDay: readonly { date: string; articles: number }[],
  outlets: readonly { outlet: string }[],
): string {
  if (perDay.length === 0) return "Belum ada berita pipeline dalam rentang ini.";
  const top = outlets[0]?.outlet;
  const tail = top ? `${top} paling banyak menulis` : "media penulisnya belum tercatat";
  if (perDay.length === 1) return `Berita hanya tercatat pada ${fmtDate(perDay[0].date, "EEEE, d MMM")}; ${tail}.`;
  const peak = perDay.reduce((p, d) => (d.articles > p.articles ? d : p));
  return `Pemberitaan memuncak pada ${fmtDate(peak.date, "EEEE, d MMM")}; ${tail}.`;
}

// ---------------------------------------------------------------- outlets

export interface OutletRow {
  outlet: string;
  type: string | null;
  articles: number | null;
  score: number | null;
  volumeRank: number | null;
  note: string | null;
  provenance: Provenance | null;
}

const OUTLET_TYPE_LABEL: Record<string, string> = {
  publik: "Media publik",
  nasional_swasta: "Nasional swasta",
  daerah: "Media daerah",
  internasional: "Internasional",
};

export function outletTypeLabel(type: string | null): string {
  if (!type) return "Belum dikategorikan";
  return OUTLET_TYPE_LABEL[type] ?? type.replace(/[-_]+/g, " ");
}

export interface TypeComparison {
  type: string | null;
  label: string;
  outlets: number;
  /** Mean Score Narasi of outlets with a score (1 decimal), null when none. */
  meanScore: number | null;
}

/** Score Narasi per media type (unweighted mean across outlets; article counts aren't printed). */
export function compareOutletTypes(rows: readonly OutletRow[]): TypeComparison[] {
  const groups = new Map<string | null, OutletRow[]>();
  for (const r of rows) groups.set(r.type, [...(groups.get(r.type) ?? []), r]);
  return [...groups]
    .map(([type, list]) => {
      const scored = list.filter((r) => r.score !== null).map((r) => r.score as number);
      const mean = scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 10) / 10 : null;
      return {
        type,
        label: outletTypeLabel(type),
        outlets: list.length,
        meanScore: mean,
      };
    })
    .sort((a, b) => (a.type === null ? 1 : b.type === null ? -1 : (b.meanScore ?? -999) - (a.meanScore ?? -999)));
}

// ---------------------------------------------------------------- articles

export type ArticleSentiment = "positif" | "netral" | "negatif";

export interface ArticleRow {
  id: number;
  title: string;
  url: string | null;
  outlet: string | null;
  publishedAt: Date | null;
  sentiment: ArticleSentiment | null;
  category: string | null;
  bullets: unknown;
  issueKey: string | null;
  clusterKey: string | null;
  /** Scope of the article's cluster in this edition (null when its cluster isn't in the edition). */
  clusterScope: string | null;
  provenance: Provenance | null;
}

/** Which media scope an article belongs to: its cluster's scope, else its issue when that is a scope, else 'umum'. */
export function articleScope(a: Pick<ArticleRow, "clusterScope" | "issueKey">, scopes: readonly string[]): string {
  if (a.clusterScope) return a.clusterScope;
  if (a.issueKey && scopes.includes(a.issueKey)) return a.issueKey;
  return "umum";
}

/** jsonb bullets -> clean string list (anything else is ignored). */
export function bulletList(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((b): b is string => typeof b === "string" && b.trim() !== "").map((b) => b.trim()) : [];
}

/** http(s) URL or null — never render other schemes as links. */
export function safeUrl(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

export function isArticleSentiment(v: unknown): v is ArticleSentiment {
  return v === "positif" || v === "netral" || v === "negatif";
}

// ---------------------------------------------------------------- pipeline: sentiment and chronology per issue

/** Labelled pipeline articles of one issue; `interim` counts labels that are not Jev's. */
export interface IssueSentimentRow {
  key: string;
  label: string;
  /** All pipeline articles of the issue in the window. */
  total: number;
  pos: number;
  neu: number;
  neg: number;
  interim: number;
}

/** Below this many labelled articles a split is printed but flagged as too small to read. */
export const MIN_LABELLED = 10;

export interface SentimentShare {
  key: string;
  label: string;
  total: number;
  labelled: number;
  /** Shares of the labelled articles, 0–100 (null when none is labelled). */
  pos: number | null;
  neu: number | null;
  neg: number | null;
  /** Positive minus negative share, −100..100 (null when none is labelled). */
  net: number | null;
  small: boolean;
}

/** Shares per issue; issues with labelled articles first (most labelled first), then the rest by volume. */
export function sentimentShares(rows: readonly IssueSentimentRow[]): SentimentShare[] {
  return rows
    .map((r) => {
      const labelled = r.pos + r.neu + r.neg;
      const pct = (n: number) => (labelled ? Math.round((n / labelled) * 1000) / 10 : null);
      const [pos, neu, neg] = [pct(r.pos), pct(r.neu), pct(r.neg)];
      return {
        key: r.key,
        label: r.label,
        total: r.total,
        labelled,
        pos,
        neu,
        neg,
        net: labelled ? Math.round(((r.pos - r.neg) / labelled) * 100) : null,
        small: labelled < MIN_LABELLED,
      };
    })
    .sort((a, b) => b.labelled - a.labelled || b.total - a.total || a.label.localeCompare(b.label, "id"));
}

export interface ChronologyCell {
  issueKey: string;
  label: string;
  /** News day (07.00 → 07.00 WIB, named by its closing day). */
  date: string;
  articles: number;
}

export interface ChronologyRow {
  key: string;
  label: string;
  /** One per day; null = the pipeline has no articles at all that day (a gap, never a zero). */
  cells: (number | null)[];
  total: number;
  /** Busiest day (earliest on ties). */
  peak: string | null;
}

/** Issue × day article counts, the `top` busiest issues first. Days without any article stay null for every row. */
export function chronologyGrid(days: readonly string[], cells: readonly ChronologyCell[], top: number): ChronologyRow[] {
  const covered = new Set(cells.map((c) => c.date));
  const byIssue = new Map<string, { label: string; counts: Map<string, number> }>();
  for (const c of cells) {
    const row = byIssue.get(c.issueKey) ?? { label: c.label, counts: new Map<string, number>() };
    byIssue.set(c.issueKey, { label: row.label, counts: new Map(row.counts).set(c.date, (row.counts.get(c.date) ?? 0) + c.articles) });
  }
  return [...byIssue]
    .map(([key, { label, counts }]) => {
      const values = days.map((d) => (covered.has(d) ? (counts.get(d) ?? 0) : null));
      const total = values.reduce<number>((s, v) => s + (v ?? 0), 0);
      const peakIdx = values.reduce<number>((best, v, i) => ((v ?? -1) > (values[best] ?? -1) ? i : best), 0);
      return { key, label, cells: values, total, peak: total > 0 ? days[peakIdx] : null };
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "id"))
    .slice(0, top);
}

/** Heat bin 0–4 of a count against the grid's busiest cell (0 = none or zero). */
export function heatBin(value: number | null, max: number): number {
  if (!value || max <= 0) return 0;
  return Math.min(4, Math.ceil((value / max) * 4));
}

// ---------------------------------------------------------------- pipeline: social media (Apify, social_posts)

export type SocialPlatform = "x" | "facebook" | "youtube" | "threads" | "tiktok" | "instagram";

const PLATFORM_LABEL: Record<SocialPlatform, string> = {
  x: "X",
  facebook: "Facebook",
  youtube: "YouTube",
  threads: "Threads",
  tiktok: "TikTok",
  instagram: "Instagram",
};

export function platformLabel(p: string): string {
  return PLATFORM_LABEL[p as SocialPlatform] ?? p;
}

/** A social_posts row as the query returns it. Citizens have no handle (pseudonymised at ingest). */
export interface SocialPostRow {
  id: number;
  platform: string;
  url: string | null;
  text: string | null;
  authorHandle: string | null;
  authorVerified: boolean;
  publishedAt: Date | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  views: number | null;
  issueKey: string | null;
  issueLabel: string | null;
}

export interface SocialPost {
  id: number;
  platform: string;
  /** "@handle" for a verified or allowlisted account, otherwise "Akun warga" (UU PDP). */
  author: string;
  verified: boolean;
  url: string | null;
  text: string | null;
  publishedAt: Date | null;
  /** likes + comments + shares; null when the platform reported none of them. */
  engagement: number | null;
  views: number | null;
  issueKey: string | null;
  issueLabel: string | null;
}

export const CITIZEN_AUTHOR = "Akun warga";

export function socialPost(r: SocialPostRow): SocialPost {
  const parts = [r.likes, r.comments, r.shares].filter((n): n is number => n !== null);
  return {
    id: r.id,
    platform: r.platform,
    author: r.authorHandle ? `@${r.authorHandle}` : CITIZEN_AUTHOR,
    verified: r.authorVerified,
    url: safeUrl(r.url),
    text: r.text,
    publishedAt: r.publishedAt,
    engagement: parts.length ? parts.reduce((a, b) => a + b, 0) : null,
    views: r.views,
    issueKey: r.issueKey,
    issueLabel: r.issueKey ? (r.issueLabel ?? r.issueKey) : null,
  };
}

export interface SocialPlatformCount {
  platform: string;
  posts: number;
  /** Posts tagged with a tracked issue. */
  tagged: number;
}

export interface SocialWatch {
  total: number;
  tagged: number;
  platforms: SocialPlatformCount[];
  top: SocialPost[];
}

/** Per-platform counts (busiest first) and the top posts by engagement for the window. */
export function socialWatch(platforms: readonly SocialPlatformCount[], top: readonly SocialPostRow[]): SocialWatch {
  return {
    total: platforms.reduce((a, p) => a + p.posts, 0),
    tagged: platforms.reduce((a, p) => a + p.tagged, 0),
    platforms: [...platforms].sort((a, b) => b.posts - a.posts || a.platform.localeCompare(b.platform)),
    top: top.map(socialPost),
  };
}

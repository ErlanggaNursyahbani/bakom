/**
 * Province map data ("Sebaran isu & sentimen per provinsi", /panduan "Skor peta provinsi"): pipeline articles in the
 * window that name a province (gazetteer.ts), with the net sentiment of the labelled ones. Pure; tested in
 * mentions.test.ts. One article can name several provinces and counts once for each.
 */
import { MIN_SAMPLE } from "@/components/programs/model";
import { articleProvinces } from "./gazetteer";

export type ArticleSentiment = "positif" | "netral" | "negatif";

export interface GeoArticle {
  id: number;
  title: string;
  snippet: string | null;
  url: string | null;
  outlet: string | null;
  publishedAt: Date | null;
  issueKey: string | null;
  sentiment: ArticleSentiment | null;
  /** Label from Jev (the production sentiment model) rather than an interim one. */
  jev: boolean;
}

export interface GeoHeadline {
  id: number;
  title: string;
  url: string | null;
  outlet: string | null;
  /** ISO string (crosses the server → client boundary). */
  publishedAt: string | null;
  sentiment: ArticleSentiment | null;
}

export interface ProvinceStat {
  key: string;
  articles: number;
  labelled: number;
  positif: number;
  netral: number;
  negatif: number;
  /** % positif − % negatif of the labelled articles, 1 decimal; null below MIN_SAMPLE labelled. */
  net: number | null;
  /** Some labels are interim (not Jev). */
  interim: boolean;
  /** Tracked issues among the province's articles, most articles first (max 3). */
  issues: { key: string; label: string; articles: number }[];
  /** Newest articles first (max HEADLINES). */
  headlines: GeoHeadline[];
}

export interface GeoLayer {
  /** "semua" or an issue key. */
  key: string;
  label: string;
  /** Articles in the layer that name at least one province. */
  located: number;
  /** Provinces with at least one article, most articles first. */
  provinces: ProvinceStat[];
}

export const ALL_LAYER = "semua";
const HEADLINES = 5;
const TOP_ISSUES = 3;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Net sentiment of labelled counts; null below the n<10 rule (programs/model MIN_SAMPLE). */
export function netOf(c: { positif: number; netral: number; negatif: number }): number | null {
  const n = c.positif + c.netral + c.negatif;
  return n < MIN_SAMPLE ? null : round1(((c.positif - c.negatif) / n) * 100);
}

const newestFirst = (a: GeoArticle, b: GeoArticle) =>
  (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0) || b.id - a.id;

function provinceStat(key: string, list: GeoArticle[], issueLabel: ReadonlyMap<string, string>): ProvinceStat {
  const count = (s: ArticleSentiment) => list.filter((a) => a.sentiment === s).length;
  const c = { positif: count("positif"), netral: count("netral"), negatif: count("negatif") };
  const byIssue = new Map<string, number>();
  for (const a of list) if (a.issueKey && issueLabel.has(a.issueKey)) byIssue.set(a.issueKey, (byIssue.get(a.issueKey) ?? 0) + 1);
  return {
    key,
    articles: list.length,
    labelled: c.positif + c.netral + c.negatif,
    ...c,
    net: netOf(c),
    interim: list.some((a) => a.sentiment !== null && !a.jev),
    issues: [...byIssue]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, TOP_ISSUES)
      .map(([k, n]) => ({ key: k, label: issueLabel.get(k)!, articles: n })),
    headlines: [...list]
      .sort(newestFirst)
      .slice(0, HEADLINES)
      .map((a) => ({
        id: a.id,
        title: a.title,
        url: a.url,
        outlet: a.outlet,
        publishedAt: a.publishedAt?.toISOString() ?? null,
        sentiment: a.sentiment,
      })),
  };
}

/**
 * One layer for all articles plus one per issue in `layers` (in that order). `issues` names every tracked issue
 * (for the drawer's "isu terkait"); articles are matched once and shared by every layer.
 */
export function geoLayers(
  articles: readonly GeoArticle[],
  issues: readonly { key: string; label: string }[],
  layers: readonly { key: string; label: string }[],
): GeoLayer[] {
  const located = articles.map((a) => ({ a, provinces: articleProvinces(a.title, a.snippet) })).filter((x) => x.provinces.size);
  const issueLabel = new Map(issues.map((i) => [i.key, i.label]));
  const build = (key: string, label: string, keep: (a: GeoArticle) => boolean): GeoLayer => {
    const rows = located.filter((x) => keep(x.a));
    const byProvince = new Map<string, GeoArticle[]>();
    for (const { a, provinces } of rows) for (const p of provinces) (byProvince.get(p) ?? byProvince.set(p, []).get(p)!).push(a);
    return {
      key,
      label,
      located: rows.length,
      provinces: [...byProvince]
        .map(([p, list]) => provinceStat(p, list, issueLabel))
        .sort((x, y) => y.articles - x.articles || x.key.localeCompare(y.key)),
    };
  };
  return [build(ALL_LAYER, "Semua isu", () => true), ...layers.map((l) => build(l.key, l.label, (a) => a.issueKey === l.key))];
}

/**
 * Legend bands for a layer: lower bounds of bands 1–5 at 1 and 10/25/50/75 % of the busiest province (rounded up,
 * duplicates dropped). Band 0 = no article. Relative to the layer so a single issue or a long range still spreads.
 */
export function bandEdges(max: number): number[] {
  if (max <= 0) return [];
  return [...new Set([1, ...[0.1, 0.25, 0.5, 0.75].map((f) => Math.ceil(max * f))])].filter((e) => e >= 1).sort((a, b) => a - b);
}

/** Band index 0..edges.length of a count. */
export function bandOf(count: number, edges: readonly number[]): number {
  return edges.filter((e) => count >= e).length;
}

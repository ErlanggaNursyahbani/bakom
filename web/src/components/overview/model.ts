/**
 * Pure logic for Hari Ini (/). Unit-tested in model.test.ts.
 */
import { toWibDate } from "@/lib/format";

export interface SeriesPoint {
  ts: Date;
  value: number | null;
}

export interface SeriesKpi {
  value: number | null;
  /** value − previous point (1 decimal); null when there is no previous point. */
  delta: number | null;
  /** WIB day of the point shown ('YYYY-MM-DD'), null when there is none. */
  day: string | null;
  /** True when the latest point is from an earlier day than the edition. */
  stale: boolean;
}

/**
 * Latest point on or before the edition's WIB day, and its delta vs the point before it.
 * `points` may come in any order; points after the edition day are ignored.
 */
export function seriesKpi(points: readonly SeriesPoint[], editionDate: string): SeriesKpi {
  const usable = points
    .filter((p) => p.value !== null && toWibDate(p.ts) <= editionDate)
    .sort((a, b) => b.ts.getTime() - a.ts.getTime());
  const [latest, prev] = usable;
  if (!latest) return { value: null, delta: null, day: null, stale: false };
  const day = toWibDate(latest.ts);
  return {
    value: latest.value,
    delta: prev ? Math.round((latest.value! - prev.value!) * 10) / 10 : null,
    day,
    stale: day < editionDate,
  };
}

/** "Mensesneg · Kepala Bakom · Polri" (empty → null). */
export function fmtActors(actors: readonly string[] | null | undefined): string | null {
  const clean = (actors ?? []).map((a) => a.trim()).filter(Boolean);
  return clean.length ? clean.join(" · ") : null;
}

export interface Shares {
  positif: number;
  netral: number;
  negatif: number;
  /** Labelled articles (the denominator). */
  labelled: number;
}

/** Labelled share per sentiment, whole %, summing to 100 (largest remainder); null when nothing is labelled. */
export function sentimentShares(c: { positif: number; netral: number; negatif: number }): Shares | null {
  const labelled = c.positif + c.netral + c.negatif;
  if (labelled === 0) return null;
  const keys = ["positif", "netral", "negatif"] as const;
  const raw = keys.map((k) => (c[k] / labelled) * 100);
  const floor = raw.map(Math.floor);
  let left = 100 - floor.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => ({ i, rem: v - floor[i] })).sort((a, b) => b.rem - a.rem);
  const out = [...floor];
  for (const { i } of order) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return { positif: out[0], netral: out[1], negatif: out[2], labelled };
}

/** First sentence of a finding ("…; " or "…. "), the whole text when there is no sentence end. Decimals stay intact. */
export function firstSentence(text: string): string {
  const m = text.trim().match(/^([\s\S]+?[.;!?])(?=\s|$)/);
  return (m ? m[1] : text.trim()).replace(/;$/, ".");
}

/** "Salin" text of the Arahan: one line each, "1. [timing] action (actors)". */
export function arahanCopyText(items: readonly { timing: string | null; action: string; actors: readonly string[] }[]): string {
  return items
    .map((a, i) => {
      const who = (a.actors ?? []).map((x) => x.trim()).filter(Boolean).join(", ");
      return `${i + 1}. ${a.timing ? `[${a.timing}] ` : ""}${a.action}${who ? ` (${who})` : ""}`;
    })
    .join("\n");
}

/**
 * Org matrix source of a Daily Brief recommendation: the short Daily Brief directive is the matrix's own "arahan"
 * row (same id, so a card here and its row there are one action); every other one is an "isu" recommendation.
 */
export function assignSource(r: { product: string; kind: string }): "arahan" | "isu" {
  return r.product === "daily" && r.kind === "arahan_ringkas" ? "arahan" : "isu";
}

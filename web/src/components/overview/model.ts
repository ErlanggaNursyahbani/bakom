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

/** Δ count vs the previous edition; null when there is no previous edition. */
export function countDelta(now: number, prev: number | null): number | null {
  return prev === null ? null : now - prev;
}

/** "Mensesneg · Kepala Bakom · Polri" (empty → null). */
export function fmtActors(actors: readonly string[] | null | undefined): string | null {
  const clean = (actors ?? []).map((a) => a.trim()).filter(Boolean);
  return clean.length ? clean.join(" · ") : null;
}

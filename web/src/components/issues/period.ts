/**
 * Pure range-mode logic for Hari Ini (/) and Isu (/isu, /isu/[key]). Unit-tested in period.test.ts.
 * Days without a snapshot stay null: never zero, never interpolated.
 */
import type { IssuePoint, IssueSeries } from "@/lib/queries/range";
import { rangeQuery } from "@/lib/range";
import type { ViralConfig } from "@/lib/viral";
import type { QueryState } from "./model";

/** VM per day of `days` (null where the issue has no snapshot or no VM). */
export function vmByDay(points: readonly Pick<IssuePoint, "date" | "vm">[], days: readonly string[]): (number | null)[] {
  const by = new Map(points.map((p) => [p.date, p.vm]));
  return days.map((d) => by.get(d) ?? null);
}

/**
 * Heatmap step 1–6 (--seq-1..6), split on the tier thresholds so the ramp reads as tiers:
 * 1–2 Rendah, 3–4 Sedang, 5–6 Tinggi (each tier halved). Null stays null (no data).
 */
export function heatStep(vm: number | null, cfg: Pick<ViralConfig, "tierGoldMin" | "tierRedMin">): number | null {
  if (vm === null) return null;
  const g = cfg.tierGoldMin;
  const r = cfg.tierRedMin;
  const edges = [g / 2, g, (g + r) / 2, r, (r + 100) / 2];
  // Tiers are "> threshold" (VM 55 is still Rendah), so a value on an edge stays in the lower step.
  return 1 + edges.filter((e) => vm > e).length;
}

/** Index runs of consecutive non-null values: [[0,2],[4,4]] for [1,2,3,null,5]. */
export function runs(values: readonly (number | null)[]): [number, number][] {
  const out: [number, number][] = [];
  values.forEach((v, i) => {
    if (v === null) return;
    const last = out[out.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else out.push([i, i]);
  });
  return out;
}

/** Issues with at least one Tinggi day. */
export const reachedTinggi = (series: readonly IssueSeries[]) => series.filter((s) => s.daysTinggi > 0).length;

/** Most days in tier Tinggi (ties: the higher average, i.e. the input order). Null when none was Tinggi. */
export function mostTinggi(series: readonly IssueSeries[]): IssueSeries | null {
  return series.reduce<IssueSeries | null>((a, s) => (s.daysTinggi > (a?.daysTinggi ?? 0) ? s : a), null);
}

/** Largest positive VM change over the period; null when nothing rose. */
export function topRiser(series: readonly IssueSeries[]): IssueSeries | null {
  return series.reduce<IssueSeries | null>((a, s) => (s.delta !== null && s.delta > (a?.delta ?? 0) ? s : a), null);
}

/** A takeaway with one emphasised phrase: `${lead}${rest}`. */
export interface Takeaway {
  lead: string;
  tone: "negative" | "gold" | null;
  rest: string;
}

/** Hari Ini in range mode: who sat in Tinggi longest, who rose most. Numbers stay in the KPI band. */
export function periodTakeaway(series: readonly IssueSeries[], days: number): Takeaway {
  // Sorted by average VM, so a null first average means no issue has a VM at all.
  if (series[0]?.avgVm == null) return { lead: "Belum ada data Viral Meter", tone: null, rest: " di periode ini." };
  const most = mostTinggi(series);
  const riser = topRiser(series);
  const anyDelta = series.some((s) => s.delta !== null);
  const rise = riser ? `${riser.label} naik paling tajam` : anyDelta ? "tidak ada isu yang naik" : null;
  if (most) {
    const lead = most.label;
    const head = ` paling sering di tier Tinggi selama ${days} hari`;
    if (riser?.key === most.key) return { lead, tone: "negative", rest: `${head} dan naik paling tajam.` };
    return { lead, tone: "negative", rest: rise ? `${head}; ${rise}.` : `${head}.` };
  }
  const top = series[0];
  return {
    lead: top.label,
    tone: null,
    rest: ` memimpin rata-rata Viral Meter selama ${days} hari; tidak ada isu di tier Tinggi${rise ? `, ${rise}` : ""}.`,
  };
}

/** /isu in range mode: what moved over the period (who leads is the Hari Ini headline). */
export function periodMovesTakeaway(series: readonly IssueSeries[], days: number): string {
  const moved = series.filter((s): s is IssueSeries & { delta: number } => s.delta !== null);
  if (moved.length === 0) return `Perubahan Viral Meter belum bisa dihitung: belum ada dua hari data dalam ${days} hari ini.`;
  const mover = moved.reduce((a, b) => (Math.abs(b.delta) > Math.abs(a.delta) ? b : a));
  if (mover.delta === 0) return `Viral Meter semua isu tidak bergerak selama ${days} hari.`;
  const up = moved.filter((s) => s.delta > 0).length;
  const down = moved.filter((s) => s.delta < 0).length;
  return `${mover.label} ${mover.delta > 0 ? "naik" : "turun"} paling tajam selama ${days} hari; ${up} isu naik, ${down} turun.`;
}

/** /isu/[key] in range mode, without numbers (they are the KPI band). */
export function issuePeriodHeadline(name: string, s: Pick<IssueSeries, "delta" | "daysTinggi">): string {
  const move = s.delta === null ? "tercatat" : s.delta > 0 ? "naik" : s.delta < 0 ? "turun" : "stabil";
  return `${name} ${move} selama periode ini dan ${s.daysTinggi > 0 ? "sempat masuk" : "tidak pernah masuk"} tier Tinggi.`;
}

/** `/isu/<key>` keeping the URL's day or range selection. */
export function periodIssueHref(key: string, current: QueryState): string {
  return `/isu/${encodeURIComponent(key)}${rangeQuery(current)}`;
}

/**
 * Pure colour logic for the VM heatmap (VmHeatmap.tsx). Unit-tested in heat.test.ts.
 *
 * A cell takes its tier's hue, the same as the bar meter (Rendah grey · Sedang gold · Tinggi red), and runs
 * from that tier's --heat-<tier>-1 to -2 across the tier's range, mixed in sRGB like the legend's gradient, so
 * the colour the browser paints is the one `heatRgb` computes. The hue jumps at the tier thresholds on purpose.
 * Each cell's text takes whichever ink contrasts more with that colour, per theme; heat.test.ts checks ≥ 4.5:1.
 */
import type { IssueSeries } from "@/lib/queries/range";
import { DEFAULT_VIRAL_CONFIG, tierOf, type Tier, type ViralConfig } from "@/lib/viral";

export type Theme = "light" | "dark";
export type HeatCfg = Pick<ViralConfig, "tierGoldMin" | "tierRedMin">;

/** Mirror of --heat-<tier>-1/2 in globals.css (heat.test.ts reads the stylesheet to keep them equal). */
export const HEAT: Record<Theme, Record<Tier, readonly [string, string]>> = {
  light: { grey: ["#eef1f4", "#d3dae1"], gold: ["#f2d58a", "#dcae45"], red: ["#f08a84", "#c42a25"] },
  dark: { grey: ["#1a2a3d", "#2c3f55"], gold: ["#6b5420", "#b8922e"], red: ["#a3302b", "#ef3b36"] },
};

/** Pure white / black inks keep every fill ≥ 4,5:1 (at worst ~4,6:1 where the two cross). */
export const INKS = ["#ffffff", "#000000"] as const;

/** The VM's tier and its position inside that tier's range (0–1, rounded to 0,1% like the CSS). */
function place(vm: number, cfg: HeatCfg): [Tier, number] {
  const v = Math.min(100, Math.max(0, vm));
  const tier = tierOf(v, cfg) ?? "grey";
  const [lo, hi] = tier === "grey" ? [0, cfg.tierGoldMin] : tier === "gold" ? [cfg.tierGoldMin, cfg.tierRedMin] : [cfg.tierRedMin, 100];
  return [tier, Math.round(((v - lo) / (hi - lo)) * 1000) / 1000];
}

/** CSS background for a VM: one of its tier's two tokens, or a mix of them. */
export function heatFill(vm: number, cfg: HeatCfg = DEFAULT_VIRAL_CONFIG): string {
  const [tier, t] = place(vm, cfg);
  if (t === 0 || t === 1) return `var(--heat-${tier}-${1 + t})`;
  return `color-mix(in srgb, var(--heat-${tier}-2) ${Math.round(t * 1000) / 10}%, var(--heat-${tier}-1))`;
}

/** The legend bar: each tier's ramp over its range, hard stops at the thresholds. */
export function heatRamp(cfg: HeatCfg = DEFAULT_VIRAL_CONFIG): string {
  const g = cfg.tierGoldMin;
  const r = cfg.tierRedMin;
  return `linear-gradient(to right, var(--heat-grey-1) 0%, var(--heat-grey-2) ${g}%, var(--heat-gold-1) ${g}%, var(--heat-gold-2) ${r}%, var(--heat-red-1) ${r}%, var(--heat-red-2) 100%)`;
}

const rgb = (hex: string) => [1, 3, 5].map((k) => Number.parseInt(hex.slice(k, k + 2), 16));

/** The painted colour of `heatFill(vm, cfg)` in a theme, as 0–255 sRGB. */
export function heatRgb(vm: number, theme: Theme, cfg: HeatCfg = DEFAULT_VIRAL_CONFIG): number[] {
  const [tier, t] = place(vm, cfg);
  const [a, b] = HEAT[theme][tier].map(rgb);
  return a.map((v, k) => v + (b[k] - v) * t);
}

function luminance(c: readonly number[]): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two sRGB colours. */
export function contrast(a: readonly number[], b: readonly number[]): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text colour for a cell of this VM in this theme: the ink with the higher contrast. */
export function heatInk(vm: number, theme: Theme, cfg: HeatCfg = DEFAULT_VIRAL_CONFIG): string {
  const bg = heatRgb(vm, theme, cfg);
  const [white, black] = INKS;
  return contrast(bg, rgb(white)) >= contrast(bg, rgb(black)) ? white : black;
}

/** Per day: VM change vs the previous day that has a value (null on gaps and the first value). */
export function dayDeltas(values: readonly (number | null)[]): (number | null)[] {
  let prev: number | null = null;
  return values.map((v) => {
    if (v === null) return null;
    const d = prev === null ? null : Math.round((v - prev) * 10) / 10;
    prev = v;
    return d;
  });
}

/** Highest latest VM first; issues without a latest value last; ties by name. */
export function byLatestVm(series: readonly IssueSeries[]): IssueSeries[] {
  return [...series].sort(
    (a, b) => (b.latest.vm ?? -1) - (a.latest.vm ?? -1) || a.label.localeCompare(b.label, "id"),
  );
}

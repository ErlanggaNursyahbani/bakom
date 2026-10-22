/**
 * Pure colour logic for the VM heatmap (VmHeatmap.tsx). Unit-tested in heat.test.ts.
 *
 * VM 0–100 maps continuously onto the --seq-1..6 ramp (stops every 20 points), mixed in sRGB like the
 * legend's linear-gradient, so the colour the browser paints is the one `heatRgb` computes. Each cell's
 * text takes whichever ink contrasts more with that colour, separately per theme (the ramp runs light →
 * dark in light theme and dark → light in dark theme); heat.test.ts checks ≥ 4.5:1 everywhere.
 */
import type { IssueSeries } from "@/lib/queries/range";

export type Theme = "light" | "dark";

/** Mirror of --seq-1..6 in globals.css (heat.test.ts reads the stylesheet to keep them equal). */
export const SEQ: Record<Theme, readonly string[]> = {
  light: ["#eef1f5", "#c9d4e3", "#9cb0cc", "#6b87af", "#3d5e8c", "#112a4f"],
  dark: ["#16263f", "#22406a", "#33598f", "#5079b0", "#7fa1d1", "#c2d4ee"],
};

/** Mid-ramp navies fail AA with a navy-black ink (4,2:1); pure black keeps every step ≥ 4,6:1. */
export const INKS = ["#ffffff", "#000000"] as const;

/** Segment index (0–4) and position in it (0–1, rounded to 0,1% like the CSS) for a VM. */
function segment(vm: number): [number, number] {
  const p = (Math.min(100, Math.max(0, vm)) / 100) * (SEQ.light.length - 1);
  const i = Math.min(Math.floor(p), SEQ.light.length - 2);
  return [i, Math.round((p - i) * 1000) / 1000];
}

/** CSS background for a VM: a --seq token, or a mix of the two around it. */
export function heatFill(vm: number): string {
  const [i, t] = segment(vm);
  if (t === 0 || t === 1) return `var(--seq-${i + 1 + t})`;
  return `color-mix(in srgb, var(--seq-${i + 2}) ${Math.round(t * 1000) / 10}%, var(--seq-${i + 1}))`;
}

const rgb = (hex: string) => [1, 3, 5].map((k) => Number.parseInt(hex.slice(k, k + 2), 16));

/** The painted colour of `heatFill(vm)` in a theme, as 0–255 sRGB. */
export function heatRgb(vm: number, theme: Theme): number[] {
  const [i, t] = segment(vm);
  const a = rgb(SEQ[theme][i]);
  const b = rgb(SEQ[theme][i + 1]);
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
export function heatInk(vm: number, theme: Theme): string {
  const bg = heatRgb(vm, theme);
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

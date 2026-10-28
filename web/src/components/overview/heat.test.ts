import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { IssueSeries } from "@/lib/queries/range";
import { HEAT, byLatestVm, contrast, dayDeltas, heatFill, heatInk, heatRamp, heatRgb, type Theme } from "./heat";

const THEMES: Theme[] = ["light", "dark"];
const TIERS = ["grey", "gold", "red"] as const;
const rgb = (hex: string) => [1, 3, 5].map((k) => Number.parseInt(hex.slice(k, k + 2), 16));

describe("HEAT mirror", () => {
  it("equals --heat-<tier>-1/2 in globals.css for both themes", () => {
    const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
    // Dark is the :root default; light overrides under [data-theme="light"].
    const light = css.indexOf(':root[data-theme="light"]');
    const read = (from: number, tier: string, n: number) =>
      // Test-only: tier and n are this file's constants.
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      new RegExp(`--heat-${tier}-${n}:\\s*(#[0-9a-f]{6})`, "i").exec(css.slice(from))?.[1].toLowerCase();
    for (const tier of TIERS) {
      expect([read(light, tier, 1), read(light, tier, 2)]).toEqual(HEAT.light[tier]);
      expect([read(0, tier, 1), read(0, tier, 2)]).toEqual(HEAT.dark[tier]);
    }
  });
});

describe("heatFill", () => {
  it("uses the tier's hue, the same tier rule as the bar meter (55 Rendah, 56 Sedang, 73 Tinggi)", () => {
    expect(heatFill(0)).toBe("var(--heat-grey-1)");
    expect(heatFill(55)).toBe("var(--heat-grey-2)");
    expect(heatFill(63.5)).toBe("color-mix(in srgb, var(--heat-gold-2) 50%, var(--heat-gold-1))");
    expect(heatFill(72)).toBe("var(--heat-gold-2)");
    expect(heatFill(86)).toBe("color-mix(in srgb, var(--heat-red-2) 50%, var(--heat-red-1))");
    expect(heatFill(100)).toBe("var(--heat-red-2)");
    expect(heatFill(-5)).toBe("var(--heat-grey-1)");
    expect(heatFill(140)).toBe("var(--heat-red-2)");
  });

  it("follows calibrated thresholds", () => {
    expect(heatFill(60, { tierGoldMin: 60, tierRedMin: 80 })).toBe("var(--heat-grey-2)");
    expect(heatFill(81, { tierGoldMin: 60, tierRedMin: 80 })).toContain("--heat-red-");
  });

  it("is continuous inside a tier; the hue only changes at a threshold", () => {
    for (const theme of THEMES) {
      for (let vm = 0; vm < 100; vm += 0.5) {
        if ((vm < 55 && vm + 0.5 > 55) || (vm < 72 && vm + 0.5 > 72) || vm === 55 || vm === 72) continue;
        const a = heatRgb(vm, theme);
        const b = heatRgb(vm + 0.5, theme);
        expect(Math.max(...a.map((v, k) => Math.abs(v - b[k])))).toBeLessThan(5);
      }
      expect(heatRgb(100, theme)).toEqual(rgb(HEAT[theme].red[1]));
    }
  });

  it("draws the legend with hard stops at the thresholds", () => {
    expect(heatRamp()).toContain("var(--heat-grey-2) 55%, var(--heat-gold-1) 55%");
    expect(heatRamp()).toContain("var(--heat-gold-2) 72%, var(--heat-red-1) 72%");
  });
});

describe("heatInk", () => {
  it("keeps every cell value at AA (≥ 4.5:1) in both themes", () => {
    for (const theme of THEMES) {
      for (let vm = 0; vm <= 100; vm += 0.1) {
        expect(contrast(heatRgb(vm, theme), rgb(heatInk(vm, theme)))).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("puts dark text on pale cells and white on deep red", () => {
    expect(heatInk(10, "light")).toBe("#000000");
    expect(heatInk(98, "light")).toBe("#ffffff");
  });

  it("computes WCAG contrast", () => {
    expect(contrast([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 5);
    expect(contrast([17, 42, 79], [17, 42, 79])).toBe(1);
  });
});

describe("dayDeltas", () => {
  it("compares with the previous day that has a value, skipping gaps", () => {
    expect(dayDeltas([60, null, 64.25, 64.25, null])).toEqual([null, null, 4.3, 0, null]);
    expect(dayDeltas([null, 50])).toEqual([null, null]);
  });
});

describe("byLatestVm", () => {
  const s = (label: string, vm: number | null): IssueSeries => ({
    key: label,
    label,
    points: [],
    latest: { date: "2026-10-23", vm, tier: vm === null ? null : "grey", level: null },
    avgVm: null,
    peak: null,
    daysTinggi: 0,
    delta: null,
  });

  it("sorts by the latest VM, issues without one last, ties by name", () => {
    expect(byLatestVm([s("B", 40), s("C", null), s("A", 80), s("D", 40)]).map((x) => x.label)).toEqual(["A", "B", "D", "C"]);
  });
});

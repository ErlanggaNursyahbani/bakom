import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { IssueSeries } from "@/lib/queries/range";
import { SEQ, byLatestVm, contrast, dayDeltas, heatFill, heatInk, heatRgb, type Theme } from "./heat";

const THEMES: Theme[] = ["light", "dark"];
const rgb = (hex: string) => [1, 3, 5].map((k) => Number.parseInt(hex.slice(k, k + 2), 16));

describe("SEQ mirror", () => {
  it("equals --seq-1..6 in globals.css for both themes", () => {
    const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");
    const dark = css.indexOf(':root[data-theme="dark"]');
    const read = (from: number) =>
      [1, 2, 3, 4, 5, 6].map((n) => new RegExp(`--seq-${n}:\\s*(#[0-9a-f]{6})`, "i").exec(css.slice(from))?.[1].toLowerCase());
    expect(read(0)).toEqual(SEQ.light);
    expect(read(dark)).toEqual(SEQ.dark);
  });
});

describe("heatFill", () => {
  it("hits the tokens on the stops and mixes the two around a value in between", () => {
    expect(heatFill(0)).toBe("var(--seq-1)");
    expect(heatFill(100)).toBe("var(--seq-6)");
    expect(heatFill(60)).toBe("var(--seq-4)");
    expect(heatFill(72)).toBe("color-mix(in srgb, var(--seq-5) 60%, var(--seq-4))");
    expect(heatFill(-5)).toBe("var(--seq-1)");
    expect(heatFill(140)).toBe("var(--seq-6)");
  });

  it("is continuous: neighbouring VMs differ by a small step, never a jump", () => {
    for (const theme of THEMES) {
      for (let vm = 0; vm < 100; vm += 0.5) {
        const a = heatRgb(vm, theme);
        const b = heatRgb(vm + 0.5, theme);
        expect(Math.max(...a.map((v, k) => Math.abs(v - b[k])))).toBeLessThan(5);
      }
      expect(heatRgb(0, theme)).toEqual(rgb(SEQ[theme][0]));
      expect(heatRgb(100, theme)).toEqual(rgb(SEQ[theme][5]));
    }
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

  it("flips with the ramp: dark text on light cells, white on dark ones", () => {
    expect(heatInk(10, "light")).toBe("#000000");
    expect(heatInk(95, "light")).toBe("#ffffff");
    expect(heatInk(10, "dark")).toBe("#ffffff");
    expect(heatInk(95, "dark")).toBe("#000000");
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

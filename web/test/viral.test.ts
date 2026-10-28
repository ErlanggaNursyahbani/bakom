import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIRAL_CALIBRATION,
  DEFAULT_VIRAL_CONFIG,
  computeVm,
  estimateVm,
  levelOf,
  logScale,
  momentumFrom,
  momentumOf,
  normalizeLevel,
  normalizeTier,
  tierOf,
  viralIndex,
  vmDelta,
} from "@/lib/viral";

describe("tierOf", () => {
  it("grey ≤ 55 < gold ≤ 72 < red", () => {
    expect(tierOf(55)).toBe("grey");
    expect(tierOf(55.1)).toBe("gold");
    expect(tierOf(72)).toBe("gold");
    expect(tierOf(72.1)).toBe("red");
    expect(tierOf(null)).toBeNull();
  });

  it("respects configured thresholds", () => {
    expect(tierOf(60, { ...DEFAULT_VIRAL_CONFIG, tierGoldMin: 65 })).toBe("grey");
  });
});

describe("levelOf", () => {
  it("Siaga when VM > 72 and kontra ≥ 60%", () => {
    expect(levelOf(73, 60)).toBe("siaga");
    expect(levelOf(72, 70)).toBe("siaga"); // via the mid rule (VM ≥ 60 & kontra ≥ 50)
  });

  it("Siaga when VM ≥ 60 and kontra ≥ 50%", () => {
    expect(levelOf(60, 50)).toBe("siaga");
    expect(levelOf(59.9, 90)).toBe("waspada");
    expect(levelOf(80, 49.9)).toBe("waspada");
  });

  it("returns null without data (never guesses)", () => {
    expect(levelOf(null, 50)).toBeNull();
    expect(levelOf(70, undefined)).toBeNull();
  });
});

describe("VM formula", () => {
  it("0,6 × viral index + 0,4 × momentum + bonus, clamped to 0–100 (the client's reference)", () => {
    expect(computeVm({ viralIndex: 0, momentum: 50 })).toBe(20);
    expect(computeVm({ viralIndex: 73.4, momentum: 51.5 })).toBe(64.6); // MSCI: indeks 73,4 · momentum 51,5
    expect(computeVm({ viralIndex: 80, momentum: 50, triggerBonus: 5 })).toBe(73);
    expect(computeVm({ viralIndex: 100, momentum: 100, triggerBonus: 20 })).toBe(100);
    expect(momentumOf(196, 28)).toBe(100); // BPJS: 196 posts vs 28
  });

  it("matches the pipeline on the shared vectors (pipeline/tests/fixtures/vm_vectors.json)", () => {
    const file = path.resolve(__dirname, "../../pipeline/tests/fixtures/vm_vectors.json");
    const v = JSON.parse(readFileSync(file, "utf8"));
    expect(v.calibration).toEqual(DEFAULT_VIRAL_CALIBRATION);
    for (const c of v.logScale) expect(logScale(c.x, c.top)).toBeCloseTo(c.expected, 9);
    for (const c of v.viralIndex) expect(viralIndex(c.values, c.tops)).toBeCloseTo(c.expected, 9);
    for (const c of v.momentum) expect(momentumOf(c.cur, c.prev)).toBeCloseTo(c.expected, 9);
    for (const c of v.momentumOf) expect(momentumFrom(c.posts, c.articles, c.min)).toEqual(c.expected);
    for (const c of v.vm) {
      expect(computeVm({ viralIndex: c.viral, momentum: c.momentum, triggerBonus: c.bonus })).toBe(c.expected);
    }
    for (const c of v.estimate) expect(estimateVm(c.articles, c.top)).toBe(c.expected);
  });

  it("computes deltas only when both editions exist", () => {
    expect(vmDelta(74.2, 61)).toBe(13.2);
    expect(vmDelta(74.2, null)).toBeNull();
  });
});

describe("normalizers", () => {
  it("maps loose seed values", () => {
    expect(normalizeLevel("Siaga (L2)")).toBe("siaga");
    expect(normalizeLevel("L3")).toBe("krisis");
    expect(normalizeTier("Merah")).toBe("red");
    expect(normalizeTier("???")).toBeNull();
  });
});

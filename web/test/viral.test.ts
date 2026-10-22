import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_VIRAL_CALIBRATION,
  DEFAULT_VIRAL_CONFIG,
  componentRefs,
  computeVm,
  levelOf,
  logRange,
  momentumOf,
  normalizeLevel,
  percentile,
  normalizeTier,
  tierOf,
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
  it("base + span × (wViral × viral index + (1 − wViral) × momentum) / 100 + bonus, clamped to 0–100", () => {
    expect(computeVm({ viralIndex: 0, momentum: 50 })).toBe(38.3);
    expect(computeVm({ viralIndex: 80, momentum: 50, triggerBonus: 5 })).toBe(76.3);
    expect(computeVm({ viralIndex: 100, momentum: 100, triggerBonus: 20 })).toBe(100);
    const old = { ...DEFAULT_VIRAL_CALIBRATION, base: 0, span: 100, wViral: 0.6 };
    expect(computeVm({ viralIndex: 80, momentum: 50 }, old)).toBe(68);
  });

  it("matches the pipeline on the shared vectors (pipeline/tests/fixtures/vm_vectors.json)", () => {
    const file = path.resolve(__dirname, "../../pipeline/tests/fixtures/vm_vectors.json");
    const v = JSON.parse(readFileSync(file, "utf8"));
    expect(v.calibration).toEqual(DEFAULT_VIRAL_CALIBRATION);
    const cal = DEFAULT_VIRAL_CALIBRATION;
    for (const c of v.percentile) expect(percentile(c.values, c.p)).toBeCloseTo(c.expected, 12);
    for (const c of v.refs) {
      const [lo, hi] = componentRefs(c.history, c.days, cal, c.kind);
      expect(lo).toBeCloseTo(c.expected[0], 12);
      expect(hi).toBeCloseTo(c.expected[1], 12);
    }
    for (const c of v.logRange) expect(logRange(c.x, c.lo, c.hi)).toBeCloseTo(c.expected, 9);
    for (const c of v.momentum) {
      const got = momentumOf(c.cur, c.base);
      if (c.expected === null) expect(got).toBeNull();
      else expect(got).toBeCloseTo(c.expected, 9);
    }
    for (const c of v.vm) {
      expect(computeVm({ viralIndex: c.viral, momentum: c.momentum, triggerBonus: c.bonus })).toBe(c.expected);
    }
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
